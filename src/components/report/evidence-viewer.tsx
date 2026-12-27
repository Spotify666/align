"use client";
// The shot, to look at: the clip (or the photo) with the one thing to fix ringed on it, or the same
// batter in kit where there is no clip any more. It can be played, slowed and stopped on any moment.
// How much there is to press follows the reader's age group (lib/age-view.ts): a child gets the
// picture, the moments and the words; from 13 there is 3D, and what to show on the picture; an adult
// can also go picture by picture, read how sure each moment is, and lay an earlier shot over this
// one. The drawing is shot-stage.ts; the playing is use-shot-player.ts.

import { forwardRef, useCallback, useContext, useEffect, useImperativeHandle, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { plainReading } from "@/engine/plain";
import { buildResult, type AnalysisResult } from "@/engine/result";
import { fixOf, fixSentence } from "@/engine/summary";
import type { AnalysisPayload, CaptureObservation } from "@/engine/types";
import { SHOWN, SWITCHES, type AgeView, type Shown } from "@/lib/age-view";
import { batterTrack, poseAt } from "@/lib/batter-track";
import { fixMark, markOf } from "@/lib/shot-mark";
import { batterCrop, shotCrop } from "@/lib/viz";
import { MomentLine } from "../common/moment-line";
import { Scrub } from "../common/scrub";
import { Chevron, Cross, Layers as LayersIcon, Pause, Play } from "../icons";
import { batterPainter, type Paint } from "./batter-painter";
import { momentsOf } from "./moments";
import { PhaseTimeline } from "./phase-timeline";
import { CompareNote, SceneInWords } from "./scene-words";
import { drawnNote } from "./shot-picture";
import { drawShot, turnedCamera } from "./shot-stage";
import { DrawnAs } from "./use-age-view";
import { useShotPlayer, type DrawFrame } from "./use-shot-player";

/** An earlier confirmed shot from the same camera position, to compare with this one. */
export interface CompareReference {
  obs: CaptureObservation;
  payload: AnalysisPayload;
  label: string;
  recordedAt: string;
  /** Contact frame in this clip and in the earlier one: the two are lined up there. */
  contactSelf: number;
  contactRef: number;
}
export interface EvidenceViewerHandle {
  seek: (frame: number, metricId?: string) => void;
}

interface Props {
  obs: CaptureObservation;
  payload: AnalysisPayload;
  age: AgeView;
  videoUrl?: string | null;
  /** Media time (s) of each analysed frame when it differs from obs.t (trimmed or slowed clips). */
  mediaTimes?: number[] | null;
  keyframes?: Record<number, string>;
  reference?: CompareReference | null;
  /** The typed result (events with state and uncertainty); built here when not passed. */
  result?: AnalysisResult;
}

type Mode = "shot" | "3d" | "compare";
const MODE_NAME: Record<Mode, string> = { shot: "The shot", "3d": "3D", compare: "Compare" };
const SHOW_NAME: Record<keyof Shown, string> = { line: "The line", points: "Body points", path: "Bat and ball path", balance: "Balance" };
const round = "grid h-[min(3rem,60px)] w-[min(3rem,60px)] shrink-0 place-items-center rounded-full";
const ALL = { x: 0, y: 0, w: 1, h: 1 };
/** Where the batter can be seen from in 3D, beside turning them by hand (degrees round and above). */
const ANGLES = [
  { id: "corner", label: "Corner", yaw: 40, pitch: 14 },
  { id: "side", label: "Side", yaw: 0, pitch: 4 },
  { id: "front", label: "Front", yaw: 90, pitch: 4 },
  { id: "above", label: "Above", yaw: 0, pitch: 80 },
] as const;

export const EvidenceViewer = forwardRef<EvidenceViewerHandle, Props>(function EvidenceViewer({ obs, payload: p, age, videoUrl, mediaTimes, keyframes, reference, result: given }, ref) {
  const result = useMemo(() => given ?? buildResult(p, obs), [given, p, obs]);
  const n = obs.body.length;
  const photo = obs.media.kind === "photo";
  const track = useMemo(() => batterTrack(obs), [obs]);
  const fix = useMemo(() => fixOf(p), [p]);
  /** The check being looked at; the thing to fix when none is. */
  const [look, setLook] = useState<string | null>(null);
  const mark = useMemo(() => (look ? markOf(p, obs, look) : fixMark(p, obs)), [look, p, obs]);
  const contact = p.events.find((e) => e.type === "contact")?.frame ?? (photo ? Math.max(0, p.position_check?.frame ?? 0) : Math.round(n / 2));
  const rest = Math.min(n - 1, mark?.frame ?? contact);

  const [mode, setMode] = useState<Mode>("shot");
  const [angle, setAngle] = useState<{ yaw: number; pitch: number }>(ANGLES[0]);
  const [options, setOptions] = useState(false);
  const [whole, setWhole] = useState(false);
  const [set, setSet] = useState<Partial<Shown>>({});
  const shown = useMemo(() => ({ ...SHOWN[age], ...Object.fromEntries(Object.entries(set).filter(([k]) => SWITCHES[age].includes(k as keyof Shown))) }) as Shown, [age, set]);

  // The pictures kept of the clip, and the figure's painter, fetched only when a picture is missing.
  const [images, setImages] = useState<Record<number, HTMLImageElement>>({});
  useEffect(() => {
    let live = true;
    for (const [k, src] of Object.entries(keyframes ?? {})) {
      const im = new Image();
      im.onload = () => live && setImages((was) => ({ ...was, [k]: im }));
      im.src = src;
    }
    return () => void (live = false);
  }, [keyframes]);
  const [paint, setPaint] = useState<Paint | null | undefined>(undefined);
  const pictured = !!videoUrl || Object.keys(keyframes ?? {}).length > 0;
  const needsFigure = !videoUrl || mode !== "shot";
  const who = useContext(DrawnAs);
  useEffect(() => {
    if (!needsFigure) return;
    let live = true;
    void batterPainter(who).then((x) => live && setPaint(() => x));
    return () => void (live = false);
  }, [needsFigure, who]);

  const canvas = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLElement>(null);
  const crop = useMemo(() => shotCrop(obs), [obs]);
  const shape = photo ? 0.8 : (crop?.shape ?? 1);
  const viewAt = useCallback(
    (f: number) => {
      const near = whole ? null : photo ? batterCrop(obs.body[f], obs.media, shape) : crop;
      if (near) return near;
      // The whole picture, inside the same frame.
      const wide = obs.media.width / obs.media.height / shape;
      return wide > 1 ? { ...ALL, y: 0.5 - wide / 2, h: wide } : { ...ALL, x: 0.5 - 1 / wide / 2, w: 1 / wide };
    },
    [whole, photo, obs, crop, shape],
  );
  const earlier = useMemo(() => (mode === "compare" && reference ? earlierShot(track, reference, obs.media.fps) : null), [mode, reference, track, obs.media.fps]);

  const times = useMemo(() => (mediaTimes && mediaTimes.length === n ? mediaTimes : obs.t.map((t) => t / 1000)), [mediaTimes, obs.t, n]);
  const playsVideo = !!videoUrl && !photo;
  const draw = useCallback<DrawFrame>((f, v, moving) => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    const [w, h] = [c?.clientWidth ?? 0, c?.clientHeight ?? 0];
    if (!c || !ctx || !w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const flat = mode === "shot";
    // A kept picture is of one frame: while the shot plays, the figure plays all of it.
    const kept = Number.isInteger(f) && !moving ? images[f] : undefined;
    const picture = !flat ? null : v && v.readyState >= 2 ? { image: v, w: v.videoWidth, h: v.videoHeight } : kept ? { image: kept, w: kept.naturalWidth, h: kept.naturalHeight } : null;
    drawShot(ctx, { size: { w, h }, obs, track, frame: f, picture, view: viewAt(Math.round(f)), camera: flat ? null : turnedCamera(track, { w, h }, angle), ground: flat ? "marked" : "strip", paint, shown: { ...shown, line: shown.line && !!p.line }, mark: moving ? null : mark, earlier: earlier && { pose: earlier(f) } });
  }, [mode, images, obs, track, viewAt, angle, paint, shown, p.line, mark, earlier]);

  const { video, frame, playing, slow, setSlow, go, toggle, redraw } = useShotPlayer({ times, film: playsVideo, rest, draw });
  // Drawn again whenever its box changes size: a turned phone, a resized window, larger text.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ro = new ResizeObserver(redraw);
    ro.observe(c);
    return () => ro.disconnect();
  }, [redraw]);

  useImperativeHandle(ref, () => ({
    seek: (f, id) => {
      const m = id ? markOf(p, obs, id) : null;
      setLook(id && id !== fix?.id ? id : null);
      setMode("shot");
      go(m?.frame ?? f);
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      wrap.current?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "center" });
    },
  }));

  // Turned by hand: a finger sideways (up and down still scrolls the page), a mouse any way.
  const hand = useRef<{ x: number; y: number } | null>(null);
  const turn = (e: PointerEvent) => {
    const from = hand.current;
    if (!from || mode === "shot") return;
    hand.current = { x: e.clientX, y: e.clientY };
    const [dx, dy] = [e.clientX - from.x, e.pointerType === "mouse" ? e.clientY - from.y : 0];
    setAngle((a) => ({ yaw: a.yaw - dx * 0.5 * track.flip, pitch: Math.max(0, Math.min(85, a.pitch + dy * 0.4)) }));
  };

  const modes: Mode[] = age === "child" || photo ? ["shot"] : age === "adult" && reference ? ["shot", "3d", "compare"] : ["shot", "3d"];
  const looked = look ? (p.metrics.find((m) => m.id === look) ?? p.observations?.find((m) => m.id === look) ?? null) : null;
  const says = looked ? plainReading(looked) : fix ? fixSentence(p, fix, "plain") : null;
  const onMark = !!mark && frame === mark.frame && !playing;
  const moments = useMemo(() => (photo ? [] : momentsOf(p, obs)), [photo, p, obs]);
  const reached = moments.reduce<number | null>((at, m, i) => (frame >= m.frame ? i : at), null);
  const stopped = moments.findIndex((m) => m.frame === frame);
  const isDrawn = mode !== "shot" || (!playsVideo && !(frame in images && !playing));
  const note = drawnNote({ obs, payload: p, track, frame, pictured, drawn: isDrawn, playing });

  return (
    <section ref={wrap} aria-label="The shot" className="min-w-0">
      {modes.length > 1 && (
        <div role="tablist" aria-label="View" className="mb-3 grid rounded-full border border-line-strong p-1 big:!grid-cols-1 big:rounded-[1.75rem]" style={{ gridTemplateColumns: `repeat(${modes.length}, minmax(0, 1fr))` }}>
          {modes.map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={`min-h-11 rounded-full px-2 transition-colors ${mode === m ? "bg-fg font-semibold text-bg" : "text-fg-muted hover:text-fg"}`}>
              {MODE_NAME[m]}
            </button>
          ))}
        </div>
      )}

      <div className="stage stage-fit" style={{ "--ar": shape } as CSSProperties}>
        {playsVideo && (
          <video ref={video} src={videoUrl!} muted playsInline preload="auto" aria-hidden className="pointer-events-none absolute left-0 top-0 h-px w-px opacity-0" onSeeked={redraw} onLoadedData={redraw} />
        )}
        <canvas
          ref={canvas}
          className={`absolute inset-0 h-full w-full ${mode === "shot" ? "" : "cursor-grab touch-pan-y active:cursor-grabbing"}`}
          role="img"
          aria-label={`${photo ? (n > 1 ? `Photo ${frame + 1} of ${n}` : "Your photo") : `The batter${stopped >= 0 ? ` at ${moments[stopped]!.name.toLowerCase()}` : ""}`}${onMark && says ? `, with a ring on what this is about: ${says}` : ""}`}
          onPointerDown={(e) => {
            if (mode === "shot") return;
            hand.current = { x: e.clientX, y: e.clientY };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={turn}
          onPointerUp={() => void (hand.current = null)}
          onPointerCancel={() => void (hand.current = null)}
        />
      </div>

      {/* What the ring on the picture says: the thing to fix, or the check being looked at. */}
      {says && (
        <div className="mt-3 flex min-h-12 items-center gap-3" aria-live="polite">
          {mark && <span aria-hidden className="h-5 w-5 shrink-0 rounded-full border-[3px] border-brand" />}
          <p className={`min-w-0 flex-1 leading-snug ${age === "child" ? "text-xl font-semibold" : "text-lg font-medium"}`}>{says}</p>
          {mark && !onMark && (
            <button type="button" onClick={() => go(mark.frame)} className="pill shrink-0">
              Show me
            </button>
          )}
          {looked && (
            <button type="button" onClick={() => setLook(null)} aria-label={`Stop showing: ${says}`} className={`${round} text-fg-muted hover:text-fg`}>
              <Cross size={20} />
            </button>
          )}
        </div>
      )}

      {photo && n > 1 && (
        <div className="mt-3 flex items-center justify-between gap-3">
          <button type="button" onClick={() => go(frame - 1)} disabled={frame === 0} className={`${round} border border-line-strong disabled:opacity-40`} aria-label="Previous photo">
            <Chevron size={20} className="rotate-180" />
          </button>
          <p className="text-center" aria-live="polite">
            Photo {frame + 1} of {n}
            {p.photo_set?.[frame]?.phase && <span className="text-fg-muted">, {p.photo_set[frame]!.phase}</span>}
          </p>
          <button type="button" onClick={() => go(frame + 1)} disabled={frame >= n - 1} className={`${round} border border-line-strong disabled:opacity-40`} aria-label="Next photo">
            <Chevron size={20} />
          </button>
        </div>
      )}

      {!photo && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={toggle} className={`${round} bg-fg text-bg`} aria-label={playing ? "Pause" : "Play"}>
            {playing ? <Pause size={20} /> : <Play size={20} />}
          </button>
          {age === "adult" && (
            <>
              <button type="button" onClick={() => go(frame - 1)} className={`${round} text-fg-muted hover:text-fg`} aria-label="Back one picture">
                <Chevron size={22} className="rotate-180" />
              </button>
              <button type="button" onClick={() => go(frame + 1)} className={`${round} text-fg-muted hover:text-fg`} aria-label="On one picture">
                <Chevron size={22} />
              </button>
            </>
          )}
          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={() => setSlow(!slow)} aria-pressed={slow} className={`pill ${slow ? "pill-on" : ""}`}>
              Slow
            </button>
            {SWITCHES[age].length > 0 && (
              <button type="button" onClick={() => setOptions(!options)} aria-expanded={options} aria-controls="viewer-options" aria-label="What to show" className={`${round} border ${options ? "border-fg text-fg" : "border-line-strong text-fg-muted hover:text-fg"}`}>
                <LayersIcon size={20} />
              </button>
            )}
          </div>
        </div>
      )}
      {!photo && options && SWITCHES[age].length > 0 && (
        <div id="viewer-options" role="group" aria-label="What to show" className="mt-3 flex flex-wrap gap-2">
          {SWITCHES[age].filter((k) => k !== "line" || !!p.line).map((k) => (
            <label key={k} className={`pill cursor-pointer ${shown[k] ? "pill-on" : ""}`}>
              <input type="checkbox" className="sr-only" checked={shown[k]} onChange={() => setSet((was) => ({ ...was, [k]: !shown[k] }))} />
              {SHOW_NAME[k]}
            </label>
          ))}
          {pictured && mode === "shot" && (
            <label className={`pill cursor-pointer ${whole ? "pill-on" : ""}`}>
              <input type="checkbox" className="sr-only" checked={whole} onChange={() => setWhole(!whole)} />
              Whole picture
            </label>
          )}
        </div>
      )}

      {!photo &&
        (age === "adult" ? (
          <PhaseTimeline events={result.events} issues={result.phaseOrder.issues} frames={n} frame={frame} times={obs.t} onSeek={go} />
        ) : (
          <>
            <Scrub max={Math.max(0, n - 1)} value={frame} onPick={go} aria-label="Move through the shot" aria-valuetext={reached === null ? "Before the shot" : moments[reached]!.name} />
            {moments.length > 0 && <MomentLine moments={moments.map((m) => m.name)} current={reached} held={stopped >= 0 && !playing ? stopped : null} onPick={(i) => go(moments[i]!.frame)} />}
          </>
        ))}
      {note && <p className="mt-2 text-sm text-fg-subtle">{note}</p>}

      {mode !== "shot" && (
        <div className="mt-4 space-y-4">
          <div role="group" aria-label="Look from" className="flex flex-wrap gap-2">
            {ANGLES.map((a) => {
              const on = angle.yaw === a.yaw && angle.pitch === a.pitch;
              return (
                <button key={a.id} type="button" aria-pressed={on} onClick={() => setAngle(a)} className={`pill ${on ? "pill-on" : ""}`}>
                  {a.label}
                </button>
              );
            })}
          </div>
          <p className="text-sm text-fg-muted">
            Drag the picture to turn it. {track.depth === "seen" ? "Two cameras saw this, so its depth is measured." : "One camera filmed this, so how near or far each part sits is an estimate."}
          </p>
          {mode === "compare" && reference && <CompareNote payload={p} reference={reference} />}
          <SceneInWords obs={obs} payload={p} front={track.scene.front} />
        </div>
      )}
    </section>
  );
});

/** The earlier shot at the same moment as this one (so many seconds from contact), standing where this batter stands: feet over feet at contact. */
function earlierShot(track: ReturnType<typeof batterTrack>, reference: CompareReference, fps: number | null) {
  const other = batterTrack(reference.obs);
  const feet = (t: typeof other, f: number) => {
    const q = poseAt(t, f);
    return q && ([(q.front_ankle[0] + q.back_ankle[0]) / 2, (q.front_ankle[2] + q.back_ankle[2]) / 2] as const);
  };
  const [here, there] = [feet(track, reference.contactSelf), feet(other, reference.contactRef)];
  const [dx, dz] = here && there ? [here[0] - there[0], here[1] - there[1]] : [0, 0];
  const pace = (reference.obs.media.fps || 30) / (fps || 30);
  return (frame: number) => {
    const q = poseAt(other, Math.max(0, Math.min(other.poses.length - 1, reference.contactRef + (frame - reference.contactSelf) * pace)));
    return q && (Object.fromEntries(Object.entries(q).map(([k, v]) => [k, k === "bat_face" || !v ? v : [v[0] + dx, v[1], v[2] + dz]])) as typeof q);
  };
}
