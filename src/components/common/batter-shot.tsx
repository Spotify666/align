"use client";
// A real front-foot defence, played by Aline's batter at half speed: the owner's own side-on clip, traced frame by
// frame and fitted to one body beforehand (lib/motion/moving.ts). On the landing page and on Home. The orange line
// joins the head, front shoulder, front knee and front toe, the line Aline reads; the moments light up as the shot
// comes to them, and pressing one stops there. One camera filmed it, so it plays from where that camera stood, and
// says so.
//
// He stands ready with the page (the shot's first picture, in its first styles), and the shot goes on from that very
// picture once the rest has arrived: pictures drawn beforehand (lib/motion/reel.ts), so no 3D is fetched or drawn here.
// The line comes with the movement, never before there is a batter to lie on. He moves only while on screen, in a visible
// tab and with motion allowed, once: he holds the defence at contact, and plays again on a tap. On a phone that saves
// data the rest is fetched only when asked for.

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { Hold } from "./hold";
import { MomentLine } from "./moment-line";
import { Pills } from "./pills";
import { useTheme } from "@/components/use-theme";
import { Play } from "@/components/icons";
import { drawnAs, type AgeView } from "@/lib/age-view";
import { FILMED, HOME_VIEW as camera, HOME_VIEWS } from "@/lib/motion/moving";
import { pictureAt, Reel, reelUrl, TIMES } from "@/lib/motion/reel";
import { toScreen } from "@/lib/motion/view";
import { askHand, loadProfile, onShownHand, shownHand, type Hand } from "@/lib/store";

const HANDS = [{ id: "right", label: "Right", name: "Right-handed" }, { id: "left", label: "Left", name: "Left-handed" }] as const;

const noSubscribe = () => () => {};

const SPEED = 0.5; // half speed: the movement is quick
/** Shorter names for the three moments, to sit under their points on a phone. */
const SHORT: Record<string, string> = { "Top of the backlift": "Backlift" };
const { moments, from } = FILMED;
/** The last picture: contact. */
const END = TIMES.length - 1;
/** How long the shot plays. */
const PLAYS_MS = ((TIMES[END]! - from) / SPEED) * 1000;

const savesData = () => !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
const stills = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The line Aline reads at each picture: head, front shoulder, front knee, front toe. */
const lineAt = (i: number, hand: Hand) => {
  const pose = FILMED.poseAt(TIMES[i]!);
  return [pose.head, pose.front_shoulder, pose.front_knee, pose.front_foot].map((q) => toScreen(HOME_VIEWS[hand], q));
};

export function BatterShot() {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const reel = useRef<Reel | null>(null);
  /** Whether the shot has been sent for, and whether it is here (false: it couldn't be). */
  const [asked, setAsked] = useState(false);
  const [here, setHere] = useState<boolean | null>(null);
  /** A phone that saves data fetches the shot only when asked: it is offered. */
  const [offered, setOffered] = useState(false);
  /** Whether the shot has been played to its end. */
  const [played, setPlayed] = useState(false);
  /** The picture showing. */
  const [at, setAt] = useState(0);
  /** The moment the batter is stopped on, or null while the shot plays. */
  const [held, setHeld] = useState<number | null>(null);
  const who = useSyncExternalStore(noSubscribe, () => drawnAs(loadProfile().ageBand), () => "adult" as AgeView);
  const theme = useTheme();
  /** Right-handed until they say otherwise, here, on their profile or at their first check. */
  const hand = useSyncExternalStore(onShownHand, shownHand, () => "right" as Hand);

  // Sent for when he is near the screen.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      if (savesData()) setOffered(true);
      else setAsked(true);
    }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // The other hand's first picture is ready before it is asked for.
  useEffect(() => {
    if (here) new Image().src = `/art/batter/stance-${hand === "left" ? "" : "left-"}${theme}.webp`;
  }, [here, hand, theme]);

  useEffect(() => {
    if (!asked) return;
    let live = true;
    let mine: Reel | null = null;
    Reel.fetch(reelUrl(who, hand, theme), PLAYS_MS).then(
      (r) => {
        if (!live) return r.dispose();
        mine = reel.current = r;
        setAt(0);
        setPlayed(false);
        setHere(true);
        r.whole.catch(() => live && setHere(false));
      },
      () => live && setHere(false),
    );
    return () => {
      live = false;
      mine?.dispose();
      reel.current = null;
      setHere(null);
    };
  }, [asked, who, hand, theme]);

  // The picture and the line over it are put on the page together.
  useLayoutEffect(() => {
    const g = canvas.current?.getContext("2d");
    const picture = reel.current?.get(at);
    if (g && picture) g.drawImage(picture, 0, 0);
  }, [here, at]);

  // Stopped on a moment, or on contact where motion isn't wanted.
  useEffect(() => {
    const r = reel.current;
    if (!here || !r) return;
    const still = held !== null ? pictureAt(moments[held]!.t) : played || stills() ? END : null;
    if (still === null) return;
    let live = true;
    void r.load(still).then((ok) => {
      if (!live || !ok) return;
      setAt(still);
      r.around(still);
    });
    return () => {
      live = false;
    };
  }, [here, held, played]);

  // The movement: only while on screen, in a visible tab, with motion allowed and no moment held.
  useEffect(() => {
    const el = wrap.current;
    const r = reel.current;
    if (!el || !r || !here || held !== null || played || stills()) return;
    let raf = 0;
    let visible = false;
    let start = 0;
    let showing = 0;
    const loop = (now: number) => {
      if (!start) start = now;
      // The clip's own clock, slowed: a moment lights up when it comes, whatever the speed of the device.
      const due = pictureAt(from + ((now - start) / 1000) * SPEED);
      // On a connection that has slowed down the clock waits for the picture, so nothing is jumped over.
      if (!r.has(due)) start = now - ((TIMES[showing]! - from) / SPEED) * 1000;
      const next = r.latest(showing, due);
      if (next !== showing) setAt((showing = next));
      if (showing === END) return setPlayed(true);
      r.around(showing);
      if (visible && !document.hidden) raf = requestAnimationFrame(loop);
    };
    const go = () => {
      cancelAnimationFrame(raf);
      if (!visible || document.hidden) return;
      start = 0;
      setAt((showing = 0));
      // The pictures about to be seen first, so it starts smoothly.
      r.around(0);
      raf = requestAnimationFrame(loop);
    };
    // He waits until most of him is in view (on a zoomed page, until he fills over half of it), clear of the bar at the bottom, and stops once he is out of it.
    const io = new IntersectionObserver((es) => {
      const e = es[es.length - 1]!;
      const seen = e.isIntersecting && (visible || e.intersectionRatio >= 0.85 || e.intersectionRect.height >= innerHeight * 0.6);
      if (seen === visible) return;
      visible = seen;
      go();
    }, { rootMargin: "0px 0px -72px 0px", threshold: [0, 0.2, 0.4, 0.6, 0.85, 1] });
    io.observe(el.querySelector(".batter-stance")!);
    document.addEventListener("visibilitychange", go);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener("visibilitychange", go);
    };
  }, [here, played, held]);

  const time = TIMES[at]!;
  const line = lineAt(at, hand);
  // The moment the shot has reached: the last one whose time has come.
  const current = here ? moments.reduce<number | null>((was, m, i) => (time >= m.t - 1e-3 ? i : was), null) : null;
  const phase = held === null ? null : FILMED.phaseAt(moments[held]!.t);
  const again = here ? held !== null || played : offered && !asked;

  return (
    <figure ref={wrap} className="batter-figure relative">
      {/* Which hand he bats with, both choices in sight and the one showing marked. In the empty corner behind him, taking no room of its own. */}
      <div className="batter-hand absolute top-0 left-0 z-10">
        <Pills
          joined
          label="The batter shown"
          labelHidden
          options={HANDS}
          value={hand}
          onChange={(h) => {
            setHeld(null);
            setPlayed(false);
            setAt(0);
            askHand(h);
            // The other batter comes in softly, with the switch.
            if (!stills()) wrap.current?.querySelector(".batter-stance")?.animate({ opacity: [0, 1] }, { duration: 360, easing: "ease-out" });
          }}
        />
      </div>
      <div className="batter-stance relative mx-auto w-full" style={{ aspectRatio: `${camera.W} / ${camera.H}`, "--ar": camera.W / camera.H } as CSSProperties}>
        <canvas ref={canvas} width={camera.W * 2} height={camera.H * 2} aria-hidden className={`absolute inset-0 h-full w-full ${here ? "" : "invisible"}`} />
        <svg viewBox={`0 0 ${camera.W} ${camera.H}`} className="absolute inset-0 h-full w-full" aria-hidden focusable="false">
          <line x1={8} y1={camera.groundY} x2={camera.W - 8} y2={camera.groundY} stroke="var(--line-strong)" strokeWidth={1.2} />
          <g className="batter-line" opacity={!here ? 0 : at === END ? 1 : 0.55}>
            <polyline points={line.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} fill="none" stroke="var(--brand)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
            {line.map(([x, y], i) => (
              <circle key={i} cx={x.toFixed(1)} cy={y.toFixed(1)} r={3.5} fill="var(--brand)" />
            ))}
          </g>
        </svg>
      </div>
      <figcaption>
        <MomentLine
          moments={moments.map((m) => SHORT[m.label] ?? m.label)}
          current={current}
          held={held}
          onPick={(i) => {
            setAsked(true);
            // Let go of, the shot plays from its start.
            if (held === i) setPlayed(false);
            setHeld(held === i ? null : i);
          }}
        />
        {/* One height, held or not, so nothing under it moves. */}
        <div className="mt-1 flex min-h-12 items-center justify-between gap-x-2 text-sm big:flex-wrap text-fg-muted">
          {here === false ? (
            <p>His shot couldn&apos;t be loaded.</p>
          ) : phase ? (
            <p aria-live="polite">
              <span className="font-semibold text-fg">{phase.label}.</span> {phase.cue}
            </p>
          ) : (
            <Hold
              more={
                <>
                  <p>A front-foot defence filmed on a phone, traced frame by frame and played at half speed by a drawn batter. It was filmed by one camera, so it is shown from where that camera stood.</p>
                  {hand === "left" && <p>The batter in the clip is right-handed. Here the same movement is played by a left-hander: right shoulder and foot in front, right hand on top of the bat.</p>}
                </>
              }
            >
              {hand === "left" ? "Drawn left-handed" : "From a real shot"}
            </Hold>
          )}
          {again && (
            <button
              type="button"
              className="ml-auto inline-flex min-h-11 shrink-0 items-center gap-1.5 px-2 font-medium text-fg"
              onClick={() => {
                setAsked(true);
                setHeld(null);
                setPlayed(false);
              }}
            >
              <Play size={16} />
              {here && held === null ? "Play again" : "Play"}
            </button>
          )}
        </div>
      </figcaption>
    </figure>
  );
}
