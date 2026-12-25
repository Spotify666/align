"use client";
// A real front-foot defence, played on Aline's mannequin: the owner's own side-on clip, traced frame
// by frame (scripts/trace/rig.py), fitted to the one rig every figure uses (src/lib/motion: every
// bone one length, the hands on the bat's grip, the planted feet held, the frames between tracked
// ones solved too), at half speed. The orange line joins the head, front shoulder, front knee and
// front toe, the line Aline reads; the moments and their cues come from the shot's own file
// (public/motion/shots), and light up exactly at the take's events. Pressing one stops there.
//
// The clip was filmed by one camera, so its depth is an estimate: it plays from where that camera
// stood, never turned round (src/lib/motion/view.ts, `canOrbit`), and says so.
//
// Like the landing's batter: a still first (contact), and the movement only while on screen, in a
// visible tab and with motion allowed; it stops on contact after three plays and plays again on a tap.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Hold } from "@/components/common/hold";
import { MomentLine } from "@/components/common/moment-line";
import { AnswerLines, type AnswerLine } from "@/components/report/answer";
import { createMannequinScene, type MannequinScene } from "@/components/model/mannequin-view";
import { Play } from "@/components/icons";
import { fitTake, phaseAt, poseAt, type Fitted } from "@/lib/motion/fit";
import { cameraFor, HOME_FRAME, loadTake, toScreen, VIEW_YAW } from "@/lib/motion/view";

const { W, H, groundY: GROUND } = HOME_FRAME;
const SPEED = 0.5; // half speed: the movement is quick
const PLAYS = 3;
/** The moments of the shot before its file has arrived: the same three, so the points are there from the start. */
const EVENTS = [{ id: "backlift_top", label: "Top of the backlift" }, { id: "foot_down", label: "Foot down" }, { id: "contact", label: "Contact" }];
const TAKE = "real-ffd-side";
/** What Aline read on this clip, in the words a report uses. */
const READ: AnswerLine[] = [
  { kind: "good", text: "The front knee bent." },
  { kind: "good", text: "A good step to the ball." },
  { kind: "fix", text: "The front shoulder came a little late." },
];
/** Shorter names for the three moments, to sit under their points on a phone. */
const SHORT: Record<string, string> = { "Top of the backlift": "Backlift" };
const camera = cameraFor({ ...HOME_FRAME, yaw: VIEW_YAW.source, pitch: 0 });

export function MotionFigure({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<Fitted | null>(null);
  /** Where the shot has got to while it plays; it rests on contact. */
  const [playing, setTime] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [plays, setPlays] = useState(0);
  /** The moment the batter is stopped on, or null while the shot plays. */
  const [held, setHeld] = useState<number | null>(null);
  const scene = useRef<MannequinScene | null>(null);

  // Fetch and fit the take once the panel is near the screen.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      loadTake(TAKE)
        .then(({ take, shot }) => {
          setFit(fitTake(take, shot));
          setTime(take.events.contact!);
        })
        .catch(() => setFailed(true));
    }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const contact = fit ? fit.take.events.contact! : 0;
  /** The time the figure shows: the held moment's, or where the shot has got to. */
  const time = fit && held !== null ? fit.take.events[fit.shot.events[held]!.id]! : playing;

  // The 3D scene, once, resting on contact. The figure is drawn from `time` (below), in the same
  // paint as the line over it.
  useEffect(() => {
    const el = box.current;
    if (!el || !fit) return;
    const s = createMannequinScene(el);
    if (!s) {
      setFailed(true);
      return;
    }
    scene.current = s;
    s.draw(poseAt(fit, contact).pose, camera);
    return () => {
      s.dispose();
      scene.current = null;
    };
  }, [fit, contact]);

  // The movement: only while on screen, in a visible tab, with motion allowed and no moment held.
  useEffect(() => {
    const el = box.current;
    if (!el || !fit || failed || held !== null || plays >= PLAYS) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t0 = fit.times[0]!;
    const end = fit.times[fit.times.length - 1]!;
    let raf = 0;
    let visible = false;
    let start = 0;
    let played = plays;
    const loop = (now: number) => {
      if (!start) start = now;
      // The take's own clock, slowed: a moment lights up at its event whatever the speed.
      const t = t0 + ((now - start) / 1000) * SPEED;
      if (t >= end + 0.4) {
        // A breath at the end, then again; after the last play, rest on contact.
        played += 1;
        if (played >= PLAYS) {
          setPlays(played);
          setTime(contact);
          return;
        }
        start = now;
      }
      setTime(Math.min(t, end));
      if (visible && !document.hidden) raf = requestAnimationFrame(loop);
    };
    const go = () => {
      cancelAnimationFrame(raf);
      if (visible && !document.hidden) {
        start = 0;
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
  }, [fit, contact, plays, held, failed]);

  // Figure and line from one time, in one paint. Drawn straight from the animation loop, the
  // figure ran a frame ahead of the line, and on each restart the line hung beside the batter.
  useLayoutEffect(() => {
    if (fit && time !== null) scene.current?.draw(poseAt(fit, time).pose, camera);
  }, [fit, time]);

  // The line Aline reads, over the figure: head, front shoulder, front knee, front toe.
  const line = useMemo(() => {
    if (!fit || time === null) return null;
    const p = poseAt(fit, time).pose;
    return [p.head, p.front_shoulder, p.front_knee, p.front_foot].map((q) => toScreen(camera, q));
  }, [fit, time]);
  const events = fit?.shot.events ?? EVENTS;
  // The moment the shot has reached: the last one whose time has come.
  const current = fit && time !== null ? events.reduce<number | null>((at, e, i) => (time >= fit.take.events[e.id]! ? i : at), null) : null;
  const phase = fit && held !== null ? phaseAt(fit.shot, { events: fit.take.events, times: fit.times }, fit.take.events[events[held]!.id]!) : null;
  const atContact = fit !== null && time !== null && time >= contact;

  return (
    <>
      <div>
        {children}
        <AnswerLines lines={READ} className="mt-6 max-lg:hidden" />
      </div>
      <div ref={wrap}>
        <div className="relative mx-auto w-full max-w-sm" style={{ aspectRatio: `${W} / ${H}` }}>
          <div ref={box} className="absolute inset-0" aria-hidden />
          <svg viewBox={`0 0 ${W} ${H}`} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
            <line x1={8} y1={GROUND} x2={W - 8} y2={GROUND} stroke="var(--line-strong)" strokeWidth={1.2} />
            {line && (
              <>
                <polyline points={line.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} fill="none" stroke="var(--brand)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" opacity={atContact ? 1 : 0.55} />
                {line.map(([x, y], i) => (
                  <circle key={i} cx={x} cy={y} r={3.5} fill="var(--brand)" />
                ))}
              </>
            )}
          </svg>
          {failed && <p className="absolute inset-0 grid place-items-center text-sm text-fg-muted">The figure couldn&apos;t be drawn on this device.</p>}
        </div>
        <MomentLine
          moments={events.map((e) => SHORT[e.label] ?? e.label)}
          current={current}
          held={held}
          onPick={(i) => {
            // The three plays start again when a held moment is let go.
            if (held === i) setPlays(0);
            setHeld(held === i ? null : i);
          }}
        />
        <div className="mt-1 flex min-h-12 items-center justify-between gap-3 text-sm text-fg-muted">
          {phase ? (
            <p aria-live="polite">
              <span className="font-semibold text-fg">{phase.label}.</span> {phase.cue}
            </p>
          ) : (
            <Hold more={<p>A front-foot defence filmed on a phone, traced frame by frame and played at half speed. It was filmed by one camera, so it is shown from where that camera stood.</p>}>A real batter, traced from a phone clip</Hold>
          )}
          {(held !== null || plays >= PLAYS) && (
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
        <AnswerLines lines={READ} className="mt-4 lg:hidden" />
      </div>
    </>
  );
}
