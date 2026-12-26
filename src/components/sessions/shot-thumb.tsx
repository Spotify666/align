"use client";
// A shot's own picture, small, cropped to the batter: the frame at contact when one was kept. It is
// read from this device only when its row comes near the screen, so a long list opens at once.

import { useEffect, useRef, useState } from "react";
import type { AnalysisPayload } from "@/engine/types";
import { decodeTracks } from "@/engine/tracks-codec";
import { getKeyframes, getTracks } from "@/lib/store";
import { batterCrop } from "@/lib/viz";
import { STATUS_META, statusKey } from "../report/status";

const W = 56;
const H = 70;

/** The kept frame that shows the shot best: contact, else the one in the middle. */
export function bestFrame(p: Pick<AnalysisPayload, "events" | "evidence_frames">): number | null {
  const kept = [...p.evidence_frames].sort((a, b) => a - b);
  if (!kept.length) return null;
  const contact = p.events.find((e) => e.type === "contact")?.frame;
  if (contact === undefined) return kept[Math.floor(kept.length / 2)]!;
  return kept.reduce((best, f) => (Math.abs(f - contact) < Math.abs(best - contact) ? f : best));
}

async function draw(canvas: HTMLCanvasElement, id: string, frame: number): Promise<boolean> {
  const [urls, tracks] = await Promise.all([getKeyframes(id, [frame]), getTracks(id)]);
  const url = urls[frame];
  if (!url) return false;
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const obs = tracks ? await decodeTracks(tracks) : null;
    // No sight of the whole batter: the middle of the picture.
    const crop = (obs && batterCrop(obs.body[frame], obs.media, W / H)) ?? { x: 0, y: 0, w: 1, h: 1 };
    const g = canvas.getContext("2d");
    if (!g) return false;
    canvas.width = W * 2;
    canvas.height = H * 2;
    const [iw, ih] = [img.naturalWidth, img.naturalHeight];
    let [sw, sh] = [crop.w * iw, crop.h * ih];
    // Never past the picture's own edge, and never stretched.
    const fit = Math.min(1, iw / sw, ih / sh, iw / (sh * (W / H)));
    [sw, sh] = [sh * fit * (W / H), sh * fit];
    const sx = Math.min(Math.max(0, (crop.x + crop.w / 2) * iw - sw / 2), iw - sw);
    const sy = Math.min(Math.max(0, (crop.y + crop.h / 2) * ih - sh / 2), ih - sh);
    g.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    return true;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** `shot`: a shot kept on this device; null for one that is only in the account. */
export function ShotThumb({ shot, status }: { shot: { id: string; payload: AnalysisPayload } | null; status: Pick<AnalysisPayload, "analysis_status" | "mode"> }) {
  const box = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [shown, setShown] = useState(false);
  const meta = STATUS_META[statusKey(status)];

  useEffect(() => {
    const el = box.current;
    const frame = shot && bestFrame(shot.payload);
    if (!el || !shot || frame === null) return;
    const near = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting) || !canvas.current) return;
        near.disconnect();
        draw(canvas.current, shot.id, frame).then(setShown).catch(() => null);
      },
      { rootMargin: "400px" },
    );
    near.observe(el);
    return () => near.disconnect();
  }, [shot]);

  return (
    <span ref={box} aria-hidden className="relative block shrink-0 rounded-xl bg-surface" style={{ width: W, height: H }}>
      <canvas ref={canvas} className={`h-full w-full rounded-xl transition-opacity duration-200 ${shown ? "" : "opacity-0"}`} />
      {/* The answer's own mark: on the picture's corner, or in its place where there is no picture. */}
      <span className={shown ? "absolute -bottom-1.5 -right-1.5 grid h-7 w-7 place-items-center rounded-full border-2 border-bg bg-surface" : "absolute inset-0 grid place-items-center"}>
        <meta.Icon size={shown ? 14 : 22} className={meta.tone} />
      </span>
    </span>
  );
}
