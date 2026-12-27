"use client";
// A real front-foot defence, played by Aline's batter at half speed: the owner's own side-on clip, traced frame by
// frame and fitted to one body beforehand (lib/motion/moving.ts). On the landing page and on Home. The orange line
// joins the head, front shoulder, front knee and front toe, the line Aline reads; the moments light up as the shot
// comes to them, and pressing one stops there. One camera filmed it, so it plays from where that camera stood, and
// says so.
//
// A still first (contact: a picture of this same batter, made by scripts/batter/stills.mjs), there with the page. The
// batter himself is fetched once the page is idle and he is near the screen; on a phone that saves data or has little
// memory, only when a moment is pressed. He moves only while on screen, in a visible tab and with motion allowed,
// stops on contact after three plays, and plays again on a tap.

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { Hold } from "./hold";
import { MomentLine } from "./moment-line";
import { Play } from "@/components/icons";
import { drawnAs, type AgeView } from "@/lib/age-view";
import { FILMED, HOME_VIEW as camera } from "@/lib/motion/moving";
import { toScreen } from "@/lib/motion/view";
import { loadProfile } from "@/lib/store";

const BatterView = dynamic(() => import("@/components/model/batter-view").then((m) => m.BatterView), { ssr: false });
const noSubscribe = () => () => {};

const SPEED = 0.5; // half speed: the movement is quick
const PLAYS = 3;
/** A device that takes longer than this over a picture (ms, the middle of the first nine) shows stills instead of a stutter. */
const STUTTER = 110;
/** Shorter names for the three moments, to sit under their points on a phone. */
const SHORT: Record<string, string> = { "Top of the backlift": "Backlift" };
const { moments, from, to } = FILMED;
const contact = moments[moments.length - 1]!.t;

/** This phone saves data, or has little memory. */
const lean = () => {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  return !!nav.connection?.saveData || (nav.deviceMemory ?? 8) < 4;
};

export function BatterShot() {
  const wrap = useRef<HTMLDivElement>(null);
  /** Whether he has been sent for. */
  const [asked, setAsked] = useState(false);
  const [drawn, setDrawn] = useState<boolean | null>(null);
  const [plays, setPlays] = useState(0);
  /** Where the shot has got to while it plays; it rests on contact. */
  const [playing, setTime] = useState(contact);
  /** The moment the batter is stopped on, or null while the shot plays. */
  const [held, setHeld] = useState<number | null>(null);
  const who = useSyncExternalStore(noSubscribe, () => drawnAs(loadProfile().ageBand), () => "adult" as AgeView);
  const time = !drawn ? contact : held === null ? playing : moments[held]!.t;
  const pose = useMemo(() => FILMED.poseAt(time), [time]);

  useEffect(() => {
    const el = wrap.current;
    if (!el || lean()) return;
    let waiting = 0;
    const idle = typeof window.requestIdleCallback === "function";
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      const ask = () => setAsked(true);
      waiting = idle ? window.requestIdleCallback(ask, { timeout: 2500 }) : window.setTimeout(ask, 600);
    }, { rootMargin: "200px" });
    io.observe(el);
    return () => {
      io.disconnect();
      if (idle) window.cancelIdleCallback(waiting);
      else window.clearTimeout(waiting);
    };
  }, []);

  // The movement: only while on screen, in a visible tab, with motion allowed and no moment held.
  useEffect(() => {
    const el = wrap.current;
    if (!el || !drawn || held !== null || plays >= PLAYS) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let visible = false;
    let start = 0;
    let played = plays;
    let before = 0;
    const took: number[] = [];
    const loop = (now: number) => {
      if (!start) start = now;
      if (before && took.length < 9 && took.push(now - before) === 9 && [...took].sort((a, b) => a - b)[4]! > STUTTER) {
        setPlays(PLAYS);
        setTime(contact);
        return;
      }
      before = now;
      // The clip's own clock, slowed: a moment lights up when it comes, whatever the speed.
      const t = from + ((now - start) / 1000) * SPEED;
      if (t >= to + 0.4) {
        // A breath at the end, then again; after the last play, rest on contact.
        played += 1;
        if (played >= PLAYS) {
          setPlays(played);
          setTime(contact);
          return;
        }
        start = now;
      }
      setTime(Math.min(t, to));
      if (visible && !document.hidden) raf = requestAnimationFrame(loop);
    };
    const go = () => {
      cancelAnimationFrame(raf);
      if (visible && !document.hidden) {
        start = 0;
        before = 0;
        raf = requestAnimationFrame(loop);
      }
    };
    const io = new IntersectionObserver((es) => {
      visible = es.some((e) => e.isIntersecting);
      go();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", go);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener("visibilitychange", go);
    };
  }, [drawn, plays, held]);

  // The line Aline reads, over the batter: head, front shoulder, front knee, front toe.
  const line = [pose.head, pose.front_shoulder, pose.front_knee, pose.front_foot].map((q) => toScreen(camera, q));
  // The moment the shot has reached: the last one whose time has come.
  const current = moments.reduce<number | null>((at, m, i) => (time >= m.t - 1e-6 ? i : at), null);
  const phase = held === null ? null : FILMED.phaseAt(time);

  return (
    <figure ref={wrap} className="batter-figure">
      <div className={`relative mx-auto w-full ${drawn ? "" : "batter-still"}`} style={{ aspectRatio: `${camera.W} / ${camera.H}`, "--ar": camera.W / camera.H } as CSSProperties}>
        {asked && <BatterView pose={pose} camera={camera} who={who} onReady={setDrawn} />}
        <svg viewBox={`0 0 ${camera.W} ${camera.H}`} className="absolute inset-0 h-full w-full" aria-hidden focusable="false">
          <line x1={8} y1={camera.groundY} x2={camera.W - 8} y2={camera.groundY} stroke="var(--line-strong)" strokeWidth={1.2} />
          {/* Without him drawn there is only the still, at contact: the line stays on it. */}
          <polyline points={line.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} fill="none" stroke="var(--brand)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" opacity={time >= contact - 1e-6 ? 1 : 0.55} />
          {line.map(([x, y], i) => (
            <circle key={i} cx={x.toFixed(1)} cy={y.toFixed(1)} r={3.5} fill="var(--brand)" />
          ))}
        </svg>
      </div>
      <figcaption>
        <MomentLine
          moments={moments.map((m) => SHORT[m.label] ?? m.label)}
          current={current}
          held={held}
          onPick={(i) => {
            setAsked(true);
            // The three plays start again when a held moment is let go.
            if (held === i) setPlays(0);
            setHeld(held === i ? null : i);
          }}
        />
        {/* One height, held or not, so nothing under it moves. */}
        <div className="mt-1 flex min-h-12 items-center justify-between gap-3 text-sm text-fg-muted">
          {drawn === false ? (
            <p>This device can&apos;t show him moving.</p>
          ) : phase ? (
            <p aria-live="polite">
              <span className="font-semibold text-fg">{phase.label}.</span> {phase.cue}
            </p>
          ) : (
            <Hold more={<p>A front-foot defence filmed on a phone, traced frame by frame and played at half speed by a drawn batter. It was filmed by one camera, so it is shown from where that camera stood.</p>}>A real batter&apos;s shot, traced from a phone clip</Hold>
          )}
          {drawn && (held !== null || plays >= PLAYS) && (
            <button
              type="button"
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 px-2 font-medium text-fg"
              onClick={() => {
                setHeld(null);
                setPlays(0);
              }}
            >
              <Play size={16} />
              {held !== null ? "Play" : "Play again"}
            </button>
          )}
        </div>
      </figcaption>
    </figure>
  );
}
