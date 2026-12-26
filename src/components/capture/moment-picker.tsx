"use client";

import { useEffect, useRef } from "react";
import type { ShotWindow } from "@/lib/capture/scan";
import { Scrub } from "../common/scrub";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
/** The start of the part that is checked moves in steps this long (seconds). */
const STEP = 0.02;

/**
 * Pick which shot to analyse when a clip holds several (practice sessions, highlights),
 * preview it on a loop, and nudge the window if needed.
 */
export function MomentPicker({
  url,
  windows,
  selected,
  onSelect,
  current,
  onAdjust,
  duration,
  windowMedia,
  scannedTo,
  cuts,
}: {
  url: string;
  windows: ShotWindow[];
  selected: number;
  onSelect: (i: number) => void;
  current: { start: number; end: number };
  onAdjust: (start: number) => void;
  duration: number;
  windowMedia: number;
  scannedTo: number;
  cuts: number;
}) {
  const v = useRef<HTMLVideoElement>(null);

  // Loop the chosen window at half speed.
  useEffect(() => {
    const el = v.current;
    if (!el) return;
    const loop = () => {
      if (el.currentTime >= current.end || el.currentTime < current.start - 0.05) el.currentTime = current.start;
    };
    el.currentTime = current.start;
    el.playbackRate = 0.5;
    el.play().catch(() => undefined);
    el.addEventListener("timeupdate", loop);
    return () => el.removeEventListener("timeupdate", loop);
  }, [current.start, current.end]);

  const many = windows.length > 1;
  const last = Math.max(0, duration - (current.end - current.start));
  return (
    <div className="space-y-6">
      <div>
        <h1 className="display text-title sm:text-5xl">{many ? `We found ${windows.length} shots` : "Is this the shot?"}</h1>
        <p className="mt-2 text-lg leading-snug text-fg-muted">{many ? "Pick one. You can check the others after." : "It should show the whole shot."}</p>
      </div>

      {many && (
        <ul className="grid grid-cols-3 gap-3 big:grid-cols-2 sm:grid-cols-4" aria-label="Shots found in the clip">
          {windows.map((w, i) => (
            <li key={w.start}>
              <button type="button" onClick={() => onSelect(i)} aria-pressed={i === selected} className="group block w-full text-left">
                <span className={`block overflow-hidden rounded-xl border-2 transition-colors ${i === selected ? "border-fg" : "border-transparent group-hover:border-line-strong"}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={w.thumb} alt="" className="aspect-[3/4] w-full bg-stage object-cover sm:aspect-video" />
                </span>
                <span className="mt-1.5 flex justify-between gap-x-2 text-sm big:flex-wrap">
                  <span className={i === selected ? "font-medium" : "text-fg-muted"}>Shot {i + 1}</span>
                  <span className="num text-fg-subtle">{clock(w.peak)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="stage relative overflow-hidden rounded-2xl">
        <video ref={v} src={url} muted playsInline preload="auto" className="mx-auto max-h-[55vh] w-full object-contain" aria-label="The chosen shot, playing over and over at half speed" />
      </div>

      {duration > windowMedia + 0.2 && (
        <div>
          <p className="font-medium">Not quite the shot?</p>
          <p className="text-sm text-fg-muted">Move the start to just before the ball is bowled.</p>
          <Scrub
            className="mt-2 w-full"
            max={Math.round(last / STEP)}
            value={Math.round(current.start / STEP)}
            onPick={(at) => onAdjust(Math.min(last, at * STEP))}
            aria-label="Where the shot starts"
            aria-valuetext={`${current.start.toFixed(1)} seconds in`}
          />
        </div>
      )}

      {windows.length > 0 && windows.every((w) => w.verified === false) && <p className="text-fg-muted">We couldn&apos;t see a whole batter, head to feet, in this clip. You can still try it.</p>}
      {(scannedTo < duration - 0.5 || cuts > 0) && (
        <p className="text-sm text-fg-subtle">
          {scannedTo < duration - 0.5 && `Aline looked at the first ${Math.max(1, Math.round(scannedTo / 60))} minutes. Move the start for anything later. `}
          {cuts > 0 && "Replays and close-ups are left out."}
        </p>
      )}
    </div>
  );
}
