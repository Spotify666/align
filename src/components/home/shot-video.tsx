"use client";
// "Learn the shot": a coach demonstrating the defence on video, and the four moves to watch
// for beside it; one shot at a time. The video is YouTube's, played in place: nothing is loaded from YouTube until
// the viewer taps play (then in its privacy-enhanced, no-cookie mode).
//
// Handedness follows the science, not a mirror. A left-handed batter is not a flipped
// right-hander: batting side and hand dominance are separate (at the 2003 World Cup most
// left-handed batters bowled right-handed, so their stronger hand was the top hand, the one
// that guides the bat), and flipping a video also turns the bowler's arm round. So the video is
// never flipped: the steps name the viewer's own sides, and say whether their stronger hand is
// on top.

import { Fold } from "../common/fold";
import { Hold } from "../common/hold";
import { Pills } from "../common/pills";
import { Play } from "../icons";
import { useState, useSyncExternalStore } from "react";
import { loadProfile } from "@/lib/store";

export type StoryShot = "front" | "back";
export type Side = "right" | "left";

/** The videos, one per shot. To use another video, change its YouTube id and credit here. */
export const SHOT_VIDEOS: Record<StoryShot, { id: string; title: string; credit: string }> = {
  front: { id: "CdlYCoqUVEQ", title: "How to play a front-foot defence", credit: "Sikana, How to Play Cricket" },
  back: { id: "sKIwkvdAyJU", title: "How to play a back-foot defence", credit: "Sikana, How to Play Cricket" },
};

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/**
 * What to watch for, in order: the four moves of each defence, with the batter's own sides
 * named. A right-hander leads with the left shoulder and foot and has the left hand on top; a
 * left-hander the right.
 */
function steps(shot: StoryShot, bats: Side): Array<{ k: string; s: string; d: string }> {
  const f = bats === "right" ? "left" : "right";
  const b = bats;
  const setUp = {
    k: "Set up",
    s: "side-on, eyes level",
    d: `Side-on, ${f} shoulder and ${f} foot toward the bowler, knees soft, eyes level. ${cap(f)} hand on top of the handle, ${b} hand just below it.`,
  };
  return shot === "front"
    ? [
        setUp,
        { k: "Pick up", s: "bat straight back", d: `The bat goes up straight back, a short pick-up with the hands by the ${b} hip. The head and ${f} shoulder start toward the line of the ball.` },
        { k: "Stride", s: `${f} foot to the ball`, d: `The ${f} foot steps to the pitch of the ball, the ${f} knee bends and the weight comes forward. The bat comes down late.` },
        {
          k: "Contact",
          s: "head over the knee, hold it",
          d: `Head over the ${f} knee, the bat beside the ${f} pad and angled down, ${f} elbow up. The top (${f}) hand guides the bat, the bottom (${b}) hand stays loose: the ball drops dead. Hold it.`,
        },
      ]
    : [
        setUp,
        { k: "Back and across", s: `${b} foot moves first`, d: `To a short ball the ${b} foot moves first, back toward the stumps and across into the line of the ball. The head stays still.` },
        { k: "Alongside", s: "stand tall, side-on", d: `The ${f} foot comes back next to the ${b} foot. Stand tall and side-on, the weight on the ${b} foot, the head forward over it.` },
        {
          k: "Contact",
          s: "elbow high, under your eyes",
          d: `${cap(f)} elbow high, the bat straight and angled down, the hands about belt height. The top (${f}) hand guides, the bottom (${b}) hand stays loose. Meet the ball under your eyes, then hold.`,
        },
      ];
}

/**
 * Which hand does the work. The top hand guides the bat and the bottom hand supports it, so
 * what matters is whether the batter's stronger hand is the top one. Batting left-handed with
 * a stronger right hand (or right-handed with a stronger left) puts it on top: the "reversed"
 * stance, which most left-handed batters use. Professionals were about 7 times more likely than
 * inexperienced batters to bat that way (Mann, Runswick & Allen, Sports Medicine 2016: an
 * association, not proof); at the 2003 World Cup, 25 of 41 left-handed batters bowled
 * right-handed (same paper).
 */
function handNote(bats: Side, stronger: Side): string {
  const top = bats === "right" ? "left" : "right";
  return stronger === top
    ? `Your stronger hand (${stronger}) is on top: let it guide the bat, and keep the bottom hand as a light support. This is the “reversed” stance most left-handed international batters use; professionals were about 7 times more likely than inexperienced batters to bat this way.`
    : `Your stronger hand (${stronger}) is at the bottom: the conventional stance. It tends to take over and push the bat at the ball: keep it loose and let the top (${top}) hand guide.`;
}

// The viewer's batting side and stronger hand: chosen once, shared by every video on the page
// and remembered on this device. Until chosen, the side in the profile (right by default) and a
// stronger right hand (as for most people).
interface Setting {
  key: string;
  initial: () => Side;
  now: Side | null;
  listeners: Set<() => void>;
}
const setting = (key: string, initial: () => Side): Setting => ({ key, initial, now: null, listeners: new Set() });
const battingSide = setting("align.demo.hand", () => loadProfile().handedness);
const strongerHand = setting("align.demo.strongHand", () => "right");

function readSetting(s: Setting): Side {
  try {
    const v = localStorage.getItem(s.key);
    if (v === "right" || v === "left") return v;
  } catch {
    /* storage unavailable */
  }
  return s.initial();
}
function changeSetting(s: Setting, v: Side) {
  s.now = v;
  try {
    localStorage.setItem(s.key, v);
  } catch {
    /* private mode: the choice lasts for this page */
  }
  s.listeners.forEach((l) => l());
}
function useSetting(s: Setting): Side {
  return useSyncExternalStore(
    (cb) => {
      s.listeners.add(cb);
      return () => s.listeners.delete(cb);
    },
    () => (s.now ??= readSetting(s)),
    () => "right",
  );
}

const SHOTS = [
  { id: "front", label: "Front foot" },
  { id: "back", label: "Back foot" },
] as const;

/** The coach's video: the picture and a play button until it is asked for, then YouTube's own player. */
function Video({ shot }: { shot: StoryShot }) {
  const video = SHOT_VIDEOS[shot];
  const [playing, setPlaying] = useState(false);
  const [thumb, setThumb] = useState(true);
  return (
    <div>
      <div className="relative aspect-video overflow-hidden rounded-3xl bg-stage text-white">
        {playing ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0&modestbranding=1&playsinline=1`}
            title={`${video.title} (${video.credit})`}
            className="absolute inset-0 h-full w-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : (
          <>
            {thumb && (
              // eslint-disable-next-line @next/next/no-img-element -- YouTube's own thumbnail, shown only until play
              <img
                src={`https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => setThumb(false)}
                className="absolute inset-0 h-full w-full object-cover opacity-70 grayscale"
              />
            )}
            <button type="button" onClick={() => setPlaying(true)} className="group absolute inset-0 grid place-items-center" aria-label={`Play the video: ${video.title}`}>
              <span className="grid h-16 w-16 place-items-center rounded-full bg-white text-black transition-transform duration-150 group-hover:scale-105">
                <Play size={28} />
              </span>
            </button>
          </>
        )}
      </div>
      <p className="text-sm text-fg-subtle">
        <a className="inline-flex min-h-11 items-center underline underline-offset-4" href={`https://www.youtube.com/watch?v=${video.id}`} target="_blank" rel="noopener noreferrer">
          {video.credit}, on YouTube
        </a>
      </p>
    </div>
  );
}

/** One defence at a time: a coach playing it, and the four moves to copy, in order. */
export function LearnTheShot({ start = "front", className = "" }: { start?: StoryShot; className?: string }) {
  const [shot, setShot] = useState<StoryShot>(start);
  const bats = useSetting(battingSide);
  const stronger = useSetting(strongerHand);
  const top = bats === "right" ? "left" : "right";
  return (
    <section aria-labelledby="learn-h" className={className}>
      <h2 id="learn-h" className="display text-3xl sm:text-4xl">Learn the shot</h2>
      <div className="mt-4 max-w-sm">
        <Pills label={<span className="sr-only">Which shot</span>} options={SHOTS} value={shot} onChange={setShot} />
      </div>
      <div className="mt-4 gap-12 lg:grid lg:grid-cols-[1.3fr_1fr]">
        <Video key={shot} shot={shot} />
        <div>
          <ol>
            {steps(shot, bats).map((s) => (
              <li key={s.k} className="border-b border-line">
                <Hold className="w-full justify-between py-2" more={<p>{s.d}</p>}>
                  <span className="grid grid-cols-[5.75rem_1fr] items-baseline gap-x-3 big:grid-cols-1">
                    <span className="font-semibold">{s.k}</span>
                    <span className="text-fg-muted">{s.s}</span>
                  </span>
                </Hold>
              </li>
            ))}
          </ol>
          <Fold title="Which hand does the work" hint={`You bat ${bats}-handed: your ${top} hand is on top.`}>
            <div className="space-y-6">
              <Pills label="How do you bat?" options={[{ id: "right", label: "Right-handed" }, { id: "left", label: "Left-handed" }]} value={bats} onChange={(v) => changeSetting(battingSide, v)} />
              <Pills label="Your stronger hand" options={[{ id: "right", label: "Right" }, { id: "left", label: "Left" }]} value={stronger} onChange={(v) => changeSetting(strongerHand, v)} />
              <p className="text-fg-muted">
                {stronger === top
                  ? "Your stronger hand is on top. Let it guide the bat, and keep the bottom hand light."
                  : `Your stronger hand is at the bottom. Keep it loose, and let your ${top} hand guide the bat.`}
              </p>
              <Hold
                more={
                  <>
                    <p>
                      The top hand guides the bat; the bottom hand supports it. Batting side is not the same as your stronger hand: at the 2003 World Cup, 25
                      of 41 left-handed batters bowled right-handed. {handNote(bats, stronger)}
                    </p>
                    <p>The video is never flipped: a flipped batter isn&apos;t a real left-hander. If the batter in it bats the other way round from you, the steps name your sides.</p>
                    <p className="text-sm">
                      Source: Mann, Runswick &amp; Allen, “Hand and eye dominance in sport: are cricket batters taught to bat back-to-front?”, Sports Medicine
                      2016 (43 professional and 93 inexperienced batters; an observed link, not proof).
                    </p>
                  </>
                }
              >
                Why
              </Hold>
            </div>
          </Fold>
        </div>
      </div>
    </section>
  );
}
