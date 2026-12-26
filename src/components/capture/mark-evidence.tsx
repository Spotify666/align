"use client";
// Marking the ball, the bat and the stumps by hand, when Aline couldn't follow them by itself. One
// thing at a time, on the clip's own pictures. A finger hides a cricket ball, so while it is down a
// round glass above it shows what is under it, larger; lifting it marks the place.

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { J } from "@/engine/types";
import type { Marks, TrackingResult } from "@/lib/capture/build-observation";
import { wrongTap, type Tap } from "@/lib/capture/check-mark";
import { seek } from "@/lib/capture/pose";
import { drawPart } from "@/lib/viz";
import { Scrub } from "../common/scrub";
import { MarkHint } from "../guide/mark-illustrations";
import { Chevron } from "../icons";

type Step = "stumps" | "bounce" | "contact" | "after" | "bat" | "done";
const ORDER: Step[] = ["stumps", "bounce", "contact", "after", "bat", "done"];

const COPY: Record<Exclude<Step, "done">, { title: string; body: string; then?: string; skip: string }> = {
  stumps: { title: "Tap the stumps", body: "The bottom of the batter's stumps first.", then: "Now the top of them.", skip: "I can't see the stumps" },
  bounce: { title: "Tap the ball as it bounces", body: "Move to the picture where it hits the pitch.", skip: "I can't see the bounce" },
  contact: { title: "Tap the ball on the bat", body: "Move to the picture where they meet.", skip: "I can't see them meet" },
  after: { title: "Tap the ball just after", body: "A few pictures on. It shows how softly you played it.", skip: "I can't see the ball" },
  bat: { title: "Tap both ends of the bat", body: "The top hand on the handle first.", then: "Now the toe of the bat.", skip: "I can't see the bat" },
};
const CHALK = "#f4f1e8";
const ORANGE = "#ff6a00";
/** The glass above the finger: its size, how far above, and how much larger it shows (pixels). */
const GLASS = { r: 54, above: 88, larger: 2.4 } as const;

export function MarkEvidence({
  video,
  tracking,
  mediaTimes,
  marks,
  onChange,
  onDone,
}: {
  video: HTMLVideoElement;
  tracking: TrackingResult;
  /** Clip time (s) of each tracked frame: the shot window rarely starts at 0:00. */
  mediaTimes: number[];
  marks: Marks;
  onChange: (m: Marks) => void;
  onDone: (final: Marks) => void;
}) {
  const n = tracking.t.length;
  const [step, setStep] = useState<Step>("stumps");
  const [frame, setFrame] = useState(Math.round(n / 2));
  const [pending, setPending] = useState<[number, number] | null>(null);
  /** Close to the batter, except for the bounce, which is well in front of them; or as picked. */
  const [picked, setPicked] = useState<boolean | null>(null);
  const near = picked ?? step !== "bounce";
  /** Where the finger, or the keyboard's pointer, is on the canvas. */
  const [aim, setAim] = useState<{ x: number; y: number } | null>(null);
  /** Why the last tap wasn't taken. */
  const [wrong, setWrong] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const aspect = tracking.width / tracking.height;

  // Suggested bat frames: start, highest hands (top of backlift), contact, end.
  const batFrames = useMemo(() => {
    let top = 0;
    let best = Infinity;
    tracking.body.forEach((fr, i) => {
      const w = fr[J.left_wrist] ?? fr[J.right_wrist];
      if (w && w[2] > 0.5 && w[1] < best) {
        best = w[1];
        top = i;
      }
    });
    const c = marks.contact?.frame ?? Math.min(n - 1, top + Math.round(tracking.fps * 0.25));
    return [...new Set([0, top, c, n - 1])].sort((a, b) => a - b);
  }, [tracking, marks.contact, n]);
  const batIndex = marks.bat.length;

  // The part of the picture shown (in shares of it), always the same shape on the screen, so the
  // controls stay under the thumb from step to step.
  const shape = aspect < 1 ? 0.8 : 1;
  const view = useMemo(() => {
    const part = (cx: number, cy: number, h: number) => {
      const w = (h * shape) / aspect;
      // Kept inside the picture where it fits; past its edges there is nothing to show.
      const from = (c: number, size: number) => (size >= 1 ? (1 - size) / 2 : Math.max(0, Math.min(1 - size, c - size / 2)));
      return { x: from(cx, w), y: from(cy, h), w, h };
    };
    const whole = part(0.5, 0.5, Math.max(1, aspect / shape));
    if (!near) return whole;
    let [x0, x1, y0, y1] = [1, 0, 1, 0];
    for (const p of tracking.body.flat()) if (p && p[2] > 0.5) [x0, x1, y0, y1] = [Math.min(x0, p[0]), Math.max(x1, p[0]), Math.min(y0, p[1]), Math.max(y1, p[1])];
    if (x1 <= x0) return whole;
    return part((x0 + x1) / 2, (y0 + y1) / 2, Math.min(whole.h, 1.6 * Math.max(y1 - y0, ((x1 - x0) * aspect) / shape)));
  }, [near, tracking.body, aspect, shape]);

  const draw = useCallback(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    const W = c.clientWidth;
    const H = c.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = W * dpr;
    c.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const X = (x: number) => ((x - view.x) / view.w) * W;
    const Y = (y: number) => ((y - view.y) / view.h) * H;
    const picture = (x: number, y: number, w: number, h: number) => drawPart(ctx, { image: video, w: video.videoWidth, h: video.videoHeight }, view, { x, y, w, h });
    if (video.readyState >= 2) picture(0, 0, W, H);
    const ring = (p: [number, number], color: string) => {
      for (const [stroke, width] of [["rgba(5,5,5,0.6)", 6], [color, 3]] as const) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.arc(X(p[0]), Y(p[1]), 11, 0, Math.PI * 2);
        ctx.stroke();
      }
    };
    for (const p of [marks.stumpsBase, marks.stumpsTop]) if (p) ring(p, step === "stumps" ? ORANGE : CHALK);
    for (const k of ["bounce", "contact", "after"] as const) {
      const mk = k === "after" ? marks.ballAfter : marks[k];
      if (mk && mk.frame === frame) ring(mk.at, step === k ? ORANGE : CHALK);
    }
    for (const b of marks.bat)
      if (b.frame === frame) {
        ctx.strokeStyle = step === "bat" ? ORANGE : CHALK;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(X(b.handle[0]), Y(b.handle[1]));
        ctx.lineTo(X(b.toe[0]), Y(b.toe[1]));
        ctx.stroke();
      }
    if (pending) ring(pending, ORANGE);
    if (!aim) return;
    // The glass: above the finger, or below it near the top of the picture.
    const at = { x: Math.max(GLASS.r + 4, Math.min(W - GLASS.r - 4, aim.x)), y: aim.y + (aim.y > GLASS.above + GLASS.r ? -1 : 1) * GLASS.above };
    ctx.save();
    ctx.beginPath();
    ctx.arc(at.x, at.y, GLASS.r, 0, Math.PI * 2);
    ctx.fillStyle = "#000";
    ctx.fill();
    ctx.clip();
    if (video.readyState >= 2) {
      const k = GLASS.larger;
      picture(at.x - aim.x * k, at.y - aim.y * k, W * k, H * k);
    }
    ctx.strokeStyle = CHALK;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      ctx.moveTo(at.x + dx * 7, at.y + dy * 7);
      ctx.lineTo(at.x + dx * GLASS.r, at.y + dy * GLASS.r);
    }
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = ORANGE;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(at.x, at.y, GLASS.r, 0, Math.PI * 2);
    ctx.stroke();
  }, [video, view, frame, marks, pending, step, aim]);

  useEffect(() => {
    let alive = true;
    seek(video, (mediaTimes[frame] ?? (tracking.t[frame] ?? 0) / 1000) + 0.0005).then(() => alive && draw());
    return () => {
      alive = false;
    };
  }, [frame, video, tracking.t, mediaTimes, draw]);

  // Move to a step and jump to a sensible frame for it.
  const goTo = (target: Step, m: Marks = marks) => {
    if (target === "after" && m.contact) setFrame(Math.min(n - 1, m.contact.frame + Math.max(2, Math.round(tracking.fps * 0.05))));
    if (target === "bat") setFrame(batFrames[Math.min(m.bat.length, batFrames.length - 1)] ?? 0);
    setPicked(null);
    setWrong(null);
    setStep(target);
    if (target === "done") onDone(m);
  };
  const next = (m: Marks = marks) => goTo(ORDER[ORDER.indexOf(step) + 1] ?? "done", m);

  const under = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: Math.max(0, Math.min(r.width, e.clientX - r.left)), y: Math.max(0, Math.min(r.height, e.clientY - r.top)) };
  };
  const mark = ({ x, y }: { x: number; y: number }) => {
    const c = canvas.current!;
    const inside = (v: number) => Math.max(0, Math.min(1, v));
    const p: [number, number] = [inside(view.x + (x / c.clientWidth) * view.w), inside(view.y + (y / c.clientHeight) * view.h)];
    const tap: Tap | null =
      step === "stumps" || step === "done" ? null : step !== "bat" ? { what: step, frame, at: p } : pending ? { what: "toe", frame, at: p, handle: pending } : { what: "handle", frame, at: p };
    const no = tap && wrongTap(tracking, marks, tap);
    setWrong(no);
    if (no) return;
    if (step === "stumps") {
      if (!marks.stumpsBase) onChange({ ...marks, stumpsBase: p });
      else {
        const m = { ...marks, stumpsTop: p };
        onChange(m);
        next(m);
      }
    } else if (step === "bounce") onChange({ ...marks, bounce: { frame, at: p } });
    else if (step === "contact") onChange({ ...marks, contact: { frame, at: p } });
    else if (step === "after") onChange({ ...marks, ballAfter: { frame, at: p } });
    else if (step === "bat") {
      if (!pending) setPending(p);
      else {
        const bat = [...marks.bat.filter((b) => b.frame !== frame), { frame, handle: pending, toe: p }];
        const m = { ...marks, bat };
        onChange(m);
        setPending(null);
        const nextFrame = batFrames[bat.length];
        if (nextFrame === undefined) next(m);
        else setFrame(nextFrame);
      }
    }
  };

  /** The arrow keys move the glass, Enter marks what is under it. */
  const onKey = (e: KeyboardEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget;
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const from = aim ?? { x: c.clientWidth / 2, y: c.clientHeight / 2 };
    if (by) {
      const far = e.shiftKey ? 20 : 3;
      setAim({ x: Math.max(0, Math.min(c.clientWidth, from.x + by[0]! * far)), y: Math.max(0, Math.min(c.clientHeight, from.y + by[1]! * far)) });
    } else if (e.key === "Enter" && aim) {
      mark(aim);
      setAim(null);
    } else return;
    e.preventDefault();
  };

  if (step === "done") return null;
  const copy = COPY[step];
  const Hint = MarkHint[step];
  const half = step === "stumps" ? !!marks.stumpsBase : step === "bat" && !!pending;
  const ready = (step === "bounce" && marks.bounce) || (step === "contact" && marks.contact) || (step === "after" && marks.ballAfter) || (step === "bat" && marks.bat.length > 0);
  const undo = () => {
    setWrong(null);
    if (step === "stumps") onChange({ ...marks, stumpsBase: null, stumpsTop: null });
    else if (step !== "bat") onChange({ ...marks, [step === "after" ? "ballAfter" : step]: null });
    else if (pending) setPending(null);
    else {
      const last = marks.bat[marks.bat.length - 1]!;
      onChange({ ...marks, bat: marks.bat.slice(0, -1) });
      setFrame(last.frame);
    }
  };
  const round = "grid h-[min(3rem,60px)] w-[min(3rem,60px)] shrink-0 place-items-center rounded-full text-fg-muted hover:text-fg";
  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-fg-muted">
            Step {ORDER.indexOf(step) + 1} of {ORDER.length - 1}
            {step === "bat" && `, picture ${Math.min(batIndex + 1, batFrames.length)} of ${batFrames.length}`}
          </p>
          <h1 className="display mt-1 text-3xl sm:text-4xl">{copy.title}</h1>
          <p className="mt-2 text-fg-muted" aria-live="polite">{half && copy.then ? copy.then : copy.body}</p>
          {wrong && <p role="alert" className="mt-2 font-medium text-bad">{wrong}</p>}
        </div>
        {/* What to tap, drawn. With large letters the words need its room, and say it too. */}
        <div className="w-28 shrink-0 overflow-hidden rounded-2xl big:hidden" aria-hidden>
          <Hint />
        </div>
      </div>

      <div className="stage stage-fit" style={{ "--ar": shape } as CSSProperties}>
        <canvas
          ref={canvas}
          tabIndex={0}
          role="application"
          aria-label={`The clip, picture ${frame + 1} of ${n}. ${copy.title}: press and lift, or move with the arrow keys and press Enter.`}
          className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setAim(under(e));
          }}
          onPointerMove={(e) => aim && e.buttons > 0 && setAim(under(e))}
          onPointerUp={(e) => {
            if (aim) mark(under(e));
            setAim(null);
          }}
          onPointerCancel={() => setAim(null)}
          onKeyDown={onKey}
          onBlur={() => setAim(null)}
        />
      </div>

      {step !== "stumps" && (
        <div className="flex items-center gap-1">
          <button type="button" className={round} onClick={() => setFrame((f) => Math.max(0, f - 1))} aria-label="Back one picture">
            <Chevron size={22} className="rotate-180" />
          </button>
          <Scrub className="min-w-0 flex-1" max={n - 1} value={frame} onPick={setFrame} aria-label="Choose the picture" aria-valuetext={`Picture ${frame + 1} of ${n}`} />
          <button type="button" className={round} onClick={() => setFrame((f) => Math.min(n - 1, f + 1))} aria-label="On one picture">
            <Chevron size={22} />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {ready && !pending && (
          <button type="button" className="btn btn-primary" onClick={() => next()}>
            {step === "bat" ? "Done" : "Next"}
          </button>
        )}
        {half || ready ? (
          <button type="button" className="btn btn-ghost" onClick={undo}>
            Undo
          </button>
        ) : (
          <button type="button" className="btn btn-ghost" onClick={() => next()}>
            {copy.skip}
          </button>
        )}
        <button type="button" className={`pill ml-auto ${near ? "" : "pill-on"}`} onClick={() => setPicked(!near)} aria-pressed={!near}>
          Whole picture
        </button>
      </div>
    </div>
  );
}
