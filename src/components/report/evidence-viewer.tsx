"use client";
// The clip (or the photo) with what Aline tracked on it, to play, slow down and stop on any moment;
// the same movement in 3D; and an earlier shot of the same kind over it. The drawing itself is in
// evidence-draw.ts, the 3D view in scene-3d.tsx.

import dynamic from "next/dynamic";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { METRICS } from "@/engine/registry";
import { buildResult, type AnalysisResult } from "@/engine/result";
import { buildScene } from "@/engine/scene";
import type { AnalysisPayload, CaptureObservation } from "@/engine/types";
import { Chevron, Cross, Layers as LayersIcon, Pause, Play } from "../icons";
import { drawEvidence, type Layers } from "./evidence-draw";
import { PhaseTimeline } from "./phase-timeline";
import { CompareNote, SceneInWords } from "./scene-words";

const Scene3D = dynamic(() => import("./scene-3d"), {
  ssr: false,
  loading: () => <p className="absolute inset-0 grid place-items-center text-white/70">Opening the 3D view…</p>,
});

export type ViewMode = "original" | "overlay" | "3d" | "compare";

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
  seek: (frame: number, highlight?: string) => void;
}

interface Props {
  obs: CaptureObservation;
  payload: AnalysisPayload;
  videoUrl?: string | null;
  /** Media time (s) of each analysed frame when it differs from obs.t (trimmed or slowed clips). */
  mediaTimes?: number[] | null;
  keyframes?: Record<number, string>;
  reference?: CompareReference | null;
  /** The typed result (events with state and uncertainty); built here when not passed. */
  result?: AnalysisResult;
}

const LAYER_NAME: Record<keyof Layers, string> = { body: "Body", bat: "Bat", ball: "Ball", balance: "Balance" };
const round = "grid h-12 w-12 shrink-0 place-items-center rounded-full";

export const EvidenceViewer = forwardRef<EvidenceViewerHandle, Props>(function EvidenceViewer({ obs, payload, videoUrl, mediaTimes, keyframes, reference, result: given }, ref) {
  const result = useMemo(() => given ?? buildResult(payload, obs), [given, payload, obs]);
  const n = obs.body.length;
  const contact = payload.events.find((e) => e.type === "contact");
  const bounce = payload.events.find((e) => e.type === "bounce")?.frame ?? null;
  const [frame, setFrame] = useState(() => {
    if (obs.media.kind === "photo") return Math.max(0, payload.photo_set?.findIndex((p) => p.phase === "contact") ?? 0);
    return contact ? contact.frame : Math.min(n - 1, Math.round(n * 0.5));
  });
  const [mode, setMode] = useState<ViewMode>("overlay");
  const [sideView, setSideView] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [slow, setSlow] = useState(true);
  const [look, setLook] = useState<string | null>(null);
  const [options, setOptions] = useState(false);
  const [layers, setLayers] = useState<Layers>({ body: true, bat: true, ball: true, balance: false });
  const [zoom, setZoom] = useState(true);
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const wrap = useRef<HTMLElement>(null);
  const scene = useMemo(() => buildScene(obs), [obs]);
  const aspect = obs.media.width / obs.media.height;
  const isPhoto = obs.media.kind === "photo";
  const alongPitch = payload.camera_view === "front_on" || payload.camera_view === "behind";
  const pictured = !!videoUrl || Object.keys(keyframes ?? {}).length > 0;
  const [kfReady, setKfReady] = useState(0);
  const kfImages = useMemo(() => {
    const out: Record<number, HTMLImageElement> = {};
    if (typeof window === "undefined" || !keyframes) return out;
    for (const [k, src] of Object.entries(keyframes)) {
      const im = new Image();
      im.onload = () => setKfReady((r) => r + 1);
      im.src = src;
      out[Number(k)] = im;
    }
    return out;
  }, [keyframes]);

  // Zoom window around the batter (all frames), keeping the frame's aspect ratio.
  const batterView = useMemo(() => {
    let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
    for (const fr of obs.body)
      for (const p of fr)
        if (p && p[2] >= 0.5) {
          x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]);
          y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]);
        }
    for (const p of [...obs.bat.toe, ...obs.bat.handle])
      if (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    if (x1 <= x0 || y1 <= y0) return { x: 0, y: 0, w: 1, h: 1 };
    let h = Math.min(1, (y1 - y0) * 1.3);
    let w = Math.min(1, Math.max((x1 - x0) * 1.5, h));
    h = Math.min(1, Math.max(h, w)); w = h;
    const cx = (x0 + x1) / 2 + w * 0.12;
    const cy = (y0 + y1) / 2;
    return { x: Math.max(0, Math.min(1 - w, cx - w / 2)), y: Math.max(0, Math.min(1 - h, cy - h / 2)), w, h };
  }, [obs]);
  const view = zoom ? batterView : { x: 0, y: 0, w: 1, h: 1 };

  useImperativeHandle(ref, () => ({
    seek: (f, id) => {
      setPlaying(false);
      setFrame(Math.max(0, Math.min(n - 1, f)));
      setLook(id ?? null);
      setMode("overlay");
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      wrap.current?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "center" });
    },
  }));

  const drawAt = useCallback((f: number) => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = c.clientWidth;
    const H = c.clientHeight;
    if (!W || !H) return;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const v = video.current;
    const kf = kfImages[f];
    const picture = v && videoUrl && v.readyState >= 2 ? { image: v, w: v.videoWidth, h: v.videoHeight } : kf?.complete && kf.naturalWidth ? { image: kf, w: kf.naturalWidth, h: kf.naturalHeight } : null;
    drawEvidence(ctx, { size: { w: W, h: H }, view, obs, scene, frame: f, picture, tracked: mode !== "original", layers, line: !!payload.line, look, bounce });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- kfReady redraws once photos/keyframes decode
  }, [mode, layers, look, obs, payload.line, bounce, scene, videoUrl, kfImages, kfReady, view.x, view.y, view.w, view.h]);
  const draw = useCallback(() => drawAt(frame), [drawAt, frame]);
  const frameRef = useRef(frame);

  // Media time of every analysed frame: the video and the tracks share this one clock.
  const times = useMemo(() => (mediaTimes && mediaTimes.length === n ? mediaTimes : obs.t.map((t) => t / 1000)), [mediaTimes, obs.t, n]);
  const playsVideo = !!videoUrl && !isPhoto;
  const playingRef = useRef(false);
  useLayoutEffect(() => {
    frameRef.current = frame;
    playingRef.current = playing;
  });
  const fracRef = useRef<number | null>(null);
  // The 3D view asks for this every screen refresh: while the video plays, the exact
  // fractional frame for the video's clock (smooth between tracked frames); else the frame.
  const frameAt = useCallback(() => {
    const v = video.current;
    if (playingRef.current && v && playsVideo && times.length > 1) {
      const t = v.currentTime;
      let lo = 0;
      let hi = times.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (times[mid]! <= t) lo = mid;
        else hi = mid - 1;
      }
      const next = times[Math.min(times.length - 1, lo + 1)]!;
      const span = next - times[lo]!;
      return Math.min(n - 1, lo + (span > 0 ? Math.max(0, Math.min(1, (t - times[lo]!) / span)) : 0));
    }
    if (playingRef.current && fracRef.current !== null) return fracRef.current;
    return frameRef.current;
  }, [playsVideo, times, n]);

  // Paused: seek the video to the frame, then draw on "seeked".
  useEffect(() => {
    const v = video.current;
    if (playing && playsVideo) return; // playback draws each displayed frame itself
    if (v && playsVideo) {
      const target = times[frame] ?? 0;
      if (Math.abs(v.currentTime - target) > 0.002) {
        v.currentTime = target;
        return;
      }
    }
    draw();
  }, [frame, draw, playsVideo, times, playing]);

  // The picture is redrawn whenever its box changes size: a turned phone, a resized window, zoomed text.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ro = new ResizeObserver(() => draw());
    ro.observe(c);
    return () => ro.disconnect();
  }, [draw]);

  // Playback in real time (or 4× slow motion). With the video, the video itself plays and
  // each displayed frame is drawn with the tracks of that same frame, so they can't drift.
  useEffect(() => {
    if (!playing || isPhoto) return;
    const v = video.current;
    if (v && playsVideo && times.length) {
      let stopped = false;
      let raf = 0;
      const nearest = (mt: number) => {
        let lo = 0;
        let hi = times.length - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (times[mid]! < mt) lo = mid + 1;
          else hi = mid;
        }
        return lo > 0 && Math.abs(times[lo - 1]! - mt) <= Math.abs(times[lo]! - mt) ? lo - 1 : lo;
      };
      const last = times[times.length - 1]!;
      const onTime = (mt: number) => {
        if (stopped) return;
        const f = nearest(mt + 0.01);
        drawAt(f);
        setFrame(f);
        if (mt >= last - 0.001 || f >= n - 1) {
          stopped = true;
          v.pause();
          setPlaying(false);
        }
      };
      type RVFC = (cb: (now: number, meta: { mediaTime: number }) => void) => number;
      const rvfc = (v as unknown as { requestVideoFrameCallback?: RVFC }).requestVideoFrameCallback?.bind(v);
      const loop = rvfc
        ? (_: number, meta: { mediaTime: number }) => {
            onTime(meta.mediaTime);
            if (!stopped) rvfc(loop);
          }
        : () => {
            onTime(v.currentTime);
            if (!stopped) raf = requestAnimationFrame(loop as () => void);
          };
      const start = frameRef.current >= n - 1 ? 0 : frameRef.current;
      v.currentTime = times[start] ?? 0;
      v.playbackRate = slow ? 0.25 : 1;
      if (rvfc) rvfc(loop);
      else raf = requestAnimationFrame(loop as () => void);
      v.play().catch(() => setPlaying(false));
      return () => {
        stopped = true;
        cancelAnimationFrame(raf);
        v.pause();
        v.playbackRate = 1;
      };
    }
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const fps = obs.media.fps ?? 30;
    const tick = (now: number) => {
      acc += ((now - last) / 1000) * fps * (slow ? 0.25 : 1);
      last = now;
      fracRef.current = Math.min(n - 1, frameRef.current + acc);
      if (acc >= 1) {
        const step = Math.floor(acc);
        acc -= step;
        setFrame((f) => {
          if (f + step >= n - 1) {
            setPlaying(false);
            return n - 1;
          }
          return f + step;
        });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, slow, n, obs.media.fps, isPhoto, playsVideo, times, drawAt]);

  const play = () => {
    if (!playing && frame >= n - 1) setFrame(0); // from the start again
    setLook(null);
    setPlaying(!playing);
  };
  const step = (by: number) => {
    setPlaying(false);
    setFrame((f) => Math.max(0, Math.min(n - 1, f + by)));
  };

  // The picture alone is only worth a tab where there is one; Compare only where there is an
  // earlier confirmed shot from the same camera position.
  const modes: Array<{ id: ViewMode; label: string }> = [
    ...(pictured ? [{ id: "original" as const, label: isPhoto ? "Photo" : "Video" }] : []),
    { id: "overlay", label: "Tracked" },
    { id: "3d", label: "3D" },
    ...(reference ? [{ id: "compare" as const, label: "Compare" }] : []),
  ];
  const flat = mode === "overlay" || mode === "original";
  const lookName = look ? (payload.metrics.find((m) => m.id === look)?.name ?? METRICS.find((m) => m.id === look)?.name ?? null) : null;

  return (
    <section ref={wrap} aria-label="Evidence viewer" className="min-w-0">
      <div role="tablist" aria-label="View" className="grid rounded-full border border-line-strong p-1" style={{ gridTemplateColumns: `repeat(${modes.length}, minmax(0, 1fr))` }}>
        {modes.map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={mode === m.id}
            onClick={() => setMode(m.id)}
            className={`min-h-11 rounded-full px-2 transition-colors ${mode === m.id ? "bg-fg font-semibold text-bg" : "text-fg-muted hover:text-fg"}`}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="stage stage-fit mt-3" style={{ "--ar": aspect } as React.CSSProperties}>
        {videoUrl && (
          <video
            ref={video}
            src={videoUrl}
            muted
            playsInline
            preload="auto"
            aria-hidden
            className="pointer-events-none absolute left-0 top-0 h-px w-px opacity-0"
            onSeeked={() => !playing && draw()}
            onLoadedData={draw}
          />
        )}
        {flat ? (
          <canvas ref={canvas} className="absolute inset-0 h-full w-full" role="img" aria-label={isPhoto ? `Photo ${frame + 1} of ${n}, with the tracked body` : "The shot at this moment, with the tracked body, bat and ball"} />
        ) : (
          <Scene3D
            obs={obs}
            frame={frame}
            frameAt={frameAt}
            angle={sideView ? "side" : "auto"}
            line={!!payload.line}
            reference={mode === "compare" && reference ? { obs: reference.obs, contactSelf: reference.contactSelf, contactRef: reference.contactRef } : null}
          />
        )}
        {lookName && mode === "overlay" && (
          <button type="button" onClick={() => setLook(null)} aria-label={`Stop showing: ${lookName}`} className="absolute left-3 top-3 inline-flex min-h-11 max-w-[85%] items-center gap-2 rounded-full bg-black/75 px-4 text-left text-sm font-semibold text-white">
            {lookName} <Cross size={16} className="shrink-0" />
          </button>
        )}
      </div>

      {isPhoto ? (
        n > 1 && (
          <div className="mt-3 flex items-center justify-between gap-3">
            <button type="button" onClick={() => step(-1)} disabled={frame === 0} className={`${round} border border-line-strong disabled:opacity-40`} aria-label="Previous photo">
              <Chevron size={20} className="rotate-180" />
            </button>
            <p className="text-center" aria-live="polite">
              Photo {frame + 1} of {n}
              {payload.photo_set?.[frame]?.phase && <span className="text-fg-muted">, {payload.photo_set[frame]!.phase}</span>}
            </p>
            <button type="button" onClick={() => step(1)} disabled={frame >= n - 1} className={`${round} border border-line-strong disabled:opacity-40`} aria-label="Next photo">
              <Chevron size={20} />
            </button>
          </div>
        )
      ) : (
        <>
          <div className="mt-3 flex items-center gap-2">
            <button type="button" onClick={play} className={`${round} bg-fg text-bg`} aria-label={playing ? "Pause" : "Play"}>
              {playing ? <Pause size={20} /> : <Play size={20} />}
            </button>
            <button type="button" onClick={() => step(-1)} className={`${round} text-fg-muted hover:text-fg`} aria-label="Back one picture">
              <Chevron size={22} className="rotate-180" />
            </button>
            <button type="button" onClick={() => step(1)} className={`${round} text-fg-muted hover:text-fg`} aria-label="On one picture">
              <Chevron size={22} />
            </button>
            <button type="button" onClick={() => setSlow((s) => !s)} aria-pressed={slow} className={`pill ml-auto ${slow ? "pill-on" : ""}`}>
              Slow
            </button>
            {flat && (
              <button type="button" onClick={() => setOptions((o) => !o)} aria-expanded={options} aria-controls="viewer-options" aria-label="What to show" className={`${round} border ${options ? "border-fg text-fg" : "border-line-strong text-fg-muted hover:text-fg"}`}>
                <LayersIcon size={20} />
              </button>
            )}
          </div>
          {flat && options && (
            <div id="viewer-options" role="group" aria-label="What to show" className="mt-3 flex flex-wrap gap-2">
              {mode === "overlay" &&
                (Object.keys(layers) as Array<keyof Layers>).map((k) => (
                  <label key={k} className={`pill cursor-pointer ${layers[k] ? "pill-on" : ""}`}>
                    <input type="checkbox" className="sr-only" checked={layers[k]} onChange={() => setLayers((l) => ({ ...l, [k]: !l[k] }))} />
                    {LAYER_NAME[k]}
                  </label>
                ))}
              {pictured && (
                <label className={`pill cursor-pointer ${zoom ? "" : "pill-on"}`}>
                  <input type="checkbox" className="sr-only" checked={!zoom} onChange={() => setZoom((z) => !z)} />
                  Whole picture
                </label>
              )}
            </div>
          )}
          <PhaseTimeline
            events={result.events}
            issues={result.phaseOrder.issues}
            frames={n}
            frame={frame}
            times={obs.t}
            onSeek={(f) => {
              setPlaying(false);
              setFrame(f);
            }}
          />
          {flat && !videoUrl && (
            <p className="mt-1 text-sm text-fg-subtle">{payload.demo ? "A made-up example, so there is no video behind it." : pictured ? "Your video isn't kept, so only a few pictures of it are here." : "Your video isn't kept: this is the movement Aline tracked."}</p>
          )}
        </>
      )}

      {!flat && (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-fg-muted">
            Drag to turn it.{" "}
            {obs.body3d ? "Two cameras saw this, so its depth is measured." : "One camera filmed this, so how near or far each part sits is an estimate."}
            {mode === "3d" && sideView && alongPitch && " Film from the side to measure it."}
          </p>
          {mode === "3d" && (
            <button type="button" className={`pill ${sideView ? "pill-on" : ""}`} aria-pressed={sideView} onClick={() => setSideView((v) => !v)}>
              From the side{alongPitch ? " (estimate)" : ""}
            </button>
          )}
          {mode === "compare" && reference && <CompareNote payload={payload} reference={reference} />}
          <SceneInWords obs={obs} payload={payload} front={scene.front} />
        </div>
      )}
    </section>
  );
});
