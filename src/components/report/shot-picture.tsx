"use client";
// Still pictures of a shot. One moment of the batter's own clip (its kept picture, or the batter in
// kit where there is none), and beside it the same moment played right: "You" and "Try this". The
// two are framed alike (lib/batter-track.ts), so what looks different is the batter. Drawn by
// shot-stage.ts, like every other picture of a shot.

import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { JOINT_LABEL } from "@/engine/pose-model";
import type { AnalysisPayload, CaptureObservation } from "@/engine/types";
import { SHOWN, type AgeView, type Shown } from "@/lib/age-view";
import { framedAlike, type BatterTrack, type Standing, type View } from "@/lib/batter-track";
import type { Camera } from "@/lib/motion/view";
import type { ShotMark } from "@/lib/shot-mark";
import { textbookShot } from "@/lib/textbook";
import { batterPainter, type Paint } from "./batter-painter";
import { sameMoment } from "./moments";
import { drawShot } from "./shot-stage";
import { DrawnAs } from "./use-age-view";

/** The shape of a still (width over height): a batter standing up. */
const SHAPE = 0.8;
/** On paper, a still is this wide in dots: sharp at the width of a page's column, light enough to send. */
const PAPER_DOTS = 720;

/**
 * What a still needs before it can be drawn: the clip's own picture of that moment, or, where none
 * was kept, whatever draws the batter in kit. `ready` once it has one, or knows this device can't.
 */
export function useParts(src: string | null | undefined, light = false): { picture: { image: HTMLImageElement; w: number; h: number } | null; paint: Paint | null | undefined; ready: boolean } {
  const [kept, setKept] = useState<{ src: string; image: HTMLImageElement | null } | null>(null);
  const [paint, setPaint] = useState<Paint | null | undefined>(undefined);
  const who = useContext(DrawnAs);
  useEffect(() => {
    if (!src) return;
    let live = true;
    const image = new Image();
    image.onload = () => live && setKept({ src, image });
    image.onerror = () => live && setKept({ src, image: null });
    image.src = src;
    return () => void (live = false);
  }, [src]);
  const loaded = src && kept?.src === src ? kept : null;
  const figure = !src || (!!loaded && !loaded.image);
  useEffect(() => {
    if (!figure) return;
    let live = true;
    void batterPainter(who, light).then((x) => live && setPaint(() => x));
    return () => void (live = false);
  }, [figure, light, who]);
  const image = loaded?.image;
  return { picture: image ? { image, w: image.naturalWidth, h: image.naturalHeight } : null, paint, ready: !!image || (figure && paint !== undefined) };
}

/** One moment of a clip, as big as the space it is given; or, for `paper`, in ink on a light page. */
export function ShotStill({ obs, track, frame, src, seen, shown, mark = null, label, paper, children }: {
  obs: CaptureObservation;
  track: BatterTrack;
  frame: number;
  /** The clip's own picture of that frame, when one was kept. */
  src?: string | null;
  /** Which part of the picture is shown at this size, and where the figure is seen from. */
  seen: (size: { w: number; h: number }) => { view: View; camera: Camera } | null;
  shown: Shown;
  mark?: ShotMark | null;
  /** What it shows, for someone who can't see it. */
  label: string;
  /** For paper: given the finished picture, for the PDF. */
  paper?: (jpeg: string) => void;
  /** Its name, under it. */
  children?: ReactNode;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { picture, paint, ready } = useParts(src, !!paper);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const draw = () => {
      const [w, h] = paper ? [PAPER_DOTS / 2, PAPER_DOTS / 2 / SHAPE] : [c.clientWidth, c.clientHeight];
      const ctx = c.getContext("2d");
      const from = w && h ? seen({ w, h }) : null;
      if (!ctx || !from) return;
      const dpr = paper ? 2 : Math.min(window.devicePixelRatio || 1, 2);
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawShot(ctx, { size: { w, h }, obs, track, frame, picture, view: from.view, camera: from.camera, ground: "line", paint: ready ? paint : undefined, shown, mark: ready ? mark : null, light: !!paper });
      if (paper && ready) {
        paper(c.toDataURL("image/jpeg", 0.85));
        c.dataset.drawn = ""; // the PDF and the print screen wait for it (print-report.tsx)
      }
    };
    draw();
    if (paper) return; // the same dots whatever size the page is
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, [obs, track, frame, picture, paint, ready, seen, shown, mark, paper]);
  return (
    <figure className={`min-w-0 ${paper ? "print-keep" : ""}`}>
      <canvas ref={ref} role="img" aria-label={label} className={`block w-full ${paper ? "rounded-xl border border-line" : "rounded-2xl bg-stage"}`} style={{ aspectRatio: SHAPE }} />
      {children && <figcaption className={paper ? "mt-1.5 text-sm" : "mt-2 text-center font-medium"}>{children}</figcaption>}
    </figure>
  );
}

/** Two batters at one moment, framed alike. Nothing at all when either isn't in their picture there. */
export function PicturePair({ you, them, keyframes, shown, mark = null, names, what, paper }: {
  you: Standing & { obs: CaptureObservation };
  them: Standing & { obs: CaptureObservation; keyframes?: Record<number, string> };
  keyframes?: Record<number, string>;
  shown: Shown;
  /** What to fix in yours: ringed on theirs too, where it is right. */
  mark?: ShotMark | null;
  names: readonly [string, string];
  /** The moment or the check it shows, for someone who can't see it. */
  what: string;
  /** For paper: given each finished picture, for the PDF. */
  paper?: (name: string, jpeg: string) => void;
}) {
  const framed = useMemo(() => {
    const at = (size: { w: number; h: number }) => framedAlike(you, them, size);
    return {
      ok: !!at({ w: 100, h: 125 }),
      you: (size: { w: number; h: number }) => {
        const f = at(size);
        return f && { view: f.view, camera: f.you };
      },
      them: (size: { w: number; h: number }) => {
        const f = at(size);
        return f?.them ? { view: f.view, camera: f.them } : null;
      },
    };
  }, [you, them]);
  const right = useMemo(() => mark && { ...mark, frame: them.frame, move: null }, [mark, them.frame]);
  const [mine, theirs] = names;
  const kept = useMemo(() => (paper ? ([(jpeg: string) => paper(mine, jpeg), (jpeg: string) => paper(theirs, jpeg)] as const) : []), [paper, mine, theirs]);
  if (!framed.ok) return null;
  return (
    <div className="grid grid-cols-2 gap-3">
      <ShotStill obs={you.obs} track={you.track} frame={you.frame} src={keyframes?.[you.frame]} seen={framed.you} shown={shown} mark={mark} label={`${mine}: ${what}`} paper={kept[0]}>
        {mine}
      </ShotStill>
      <ShotStill obs={them.obs} track={them.track} frame={them.frame} seen={framed.them} shown={shown} mark={right} label={`${theirs}: ${what}`} paper={kept[1]}>
        {theirs}
      </ShotStill>
    </div>
  );
}

/** What the pair says of itself, under it. */
export const TRY_THIS = "“Try this” is a drawing, not a real player.";

/** A check to fix, in two pictures: the batter's own shot, with the ring and the arrow, and the textbook at the same moment. */
export function YouAndRight({ p, obs, track, keyframes, mark, age, what, paper }: { p: AnalysisPayload; obs: CaptureObservation; track: BatterTrack; keyframes?: Record<number, string>; mark: ShotMark; age: AgeView; what: string; paper?: (name: string, jpeg: string) => void }) {
  const pair = useMemo(() => {
    const right = textbookShot(p.requested_shot ?? "front_foot_defence", p.handedness ?? obs.athlete.handedness);
    return { you: { obs, track, frame: mark.frame }, them: { obs: right.obs, track: right.track, frame: sameMoment(p, obs, mark.frame, right) } };
  }, [p, obs, track, mark.frame]);
  return <PicturePair {...pair} keyframes={keyframes} shown={SHOWN[age]} mark={mark} names={PAIR} what={what} paper={paper} />;
}

const PAIR = ["You", "Try this"] as const;

/** What isn't in a picture, or is a guess in it, in one quiet line. */
export function drawnNote({ obs, payload, track, frame, pictured, drawn, playing }: { obs: CaptureObservation; payload: AnalysisPayload; track: BatterTrack; frame: number; pictured: boolean; drawn: boolean; playing: boolean }): string | null {
  if (!drawn) return null;
  const photo = obs.media.kind === "photo";
  const why = payload.demo
    ? `A made-up example, so there is no ${photo ? "photo" : "video"} behind it.`
    : pictured
      ? `Drawn from your ${photo ? "photo" : "video"}.`
      : `Your ${photo ? "photo" : "video"} isn't kept, so this is drawn from it.`;
  const guessed = playing ? [] : (track.hidden[frame] ?? []).filter((j) => !/(heel|foot)$/.test(j)).map((j) => JOINT_LABEL[j].toLowerCase());
  const guess = guessed.length > 3 ? "Parts of the body weren't seen here, so their place is a guess." : guessed.length ? `The ${listed(guessed)} ${guessed.length > 1 ? "weren't" : "wasn't"} seen here, so ${guessed.length > 1 ? "their" : "its"} place is a guess.` : "";
  const bat = obs.bat.source === "none" ? "The bat wasn't followed, so it isn't drawn." : "";
  return [why, guess || bat].filter(Boolean).join(" ");
}
const listed = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
