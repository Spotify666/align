"use client";
// The shot's timeline under the picture: one bar to move along, the moments of the shot as points
// on a line, and one sentence saying which moment this is and how it was found. How sure the
// timing is, and why a moment is missing, open from that sentence.

import { useState } from "react";
import type { EventResult, PhaseOrderIssue } from "@/engine/result";
import { EVENT_LABEL, foundBy, momentWords } from "@/lib/viz";
import { Hold } from "../common/hold";
import { MomentLine } from "../common/moment-line";

const STATE: Record<Exclude<EventResult["state"], "missing">, string> = { detected: "Seen", inferred: "Estimated", corrected: "Marked by you" };
const SOURCE: Record<string, string> = { body: "the body", bat: "the bat", ball: "the ball", user_mark: "your mark", pitch_scale: "the pitch markings", depth: "the depth" };
const nameOf = (e: EventResult) => EVENT_LABEL[e.type] ?? e.label;

export function PhaseTimeline({ events, issues, frames, frame, times, onSeek }: { events: EventResult[]; issues: PhaseOrderIssue[]; frames: number; frame: number; times: number[]; onSeek: (frame: number) => void }) {
  const [picked, setPicked] = useState<EventResult["type"] | null>(null);
  const share = (f: number) => (frames > 1 ? Math.max(0, Math.min(frames - 1, f)) / (frames - 1) : 0);
  const t0 = times[0] ?? 0;
  const secs = (f: number) => (((times[f] ?? 0) - t0) / 1000).toFixed(2);

  const found = events.filter((e) => e.frame !== null).sort((a, b) => a.frame! - b.frame!);
  const moments = found.length ? [...found, ...events.filter((e) => e.frame === null)] : [];
  // The moment being explained: the one picked, while the bar is still on it (or it has no place on it).
  const chosen = moments.find((e) => e.type === picked);
  const now = chosen && (chosen.frame === null || chosen.frame === frame) ? chosen : (found.find((e) => e.frame === frame) ?? null);
  const at = now ? moments.indexOf(now) : null;
  const related = now ? issues.filter((i) => i.a === now.type || i.b === now.type) : [];
  const give = now?.uncertainty?.ms ? now.uncertainty.ms / 1000 : null;

  const go = (i: number) => {
    const e = moments[i]!;
    setPicked(e.type);
    if (e.frame !== null) onSeek(e.frame);
  };

  return (
    <div className="select-none">
      <div className="relative">
        {/* Where each moment falls. The bar's own thumb is 22 px wide: its middle runs 11 px inside each end. */}
        <div className="pointer-events-none absolute inset-x-[11px] top-1/2" aria-hidden>
          {found.map((e) => (
            <span key={e.id} className={`absolute w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${e === now ? "h-0" : e.type === "contact" ? "h-4 bg-fg" : "h-2.5 bg-fg-subtle"}`} style={{ left: `${share(e.frame!) * 100}%` }} />
          ))}
        </div>
        <input
          type="range"
          min={0}
          max={Math.max(0, frames - 1)}
          value={frame}
          onChange={(e) => onSeek(Number(e.target.value))}
          className="scrub relative"
          aria-label="Move through the shot"
          aria-valuetext={`${secs(frame)} of ${secs(frames - 1)} seconds${now ? `, ${nameOf(now).toLowerCase()}` : ""}`}
        />
      </div>
      {moments.length > 0 && <MomentLine moments={moments.map(nameOf)} current={at} held={at} onPick={go} missing={moments.map((e) => e.frame === null)} />}
      <div className="mt-3 min-h-[3.5rem]" aria-live="polite">
        {!now ? (
          <p className="text-fg-muted">
            <span className="num">{secs(frame)} s</span> in
          </p>
        ) : now.state === "missing" ? (
          <p>
            <span className="font-semibold">{nameOf(now)} wasn&apos;t found.</span> <span className="text-fg-muted">{now.limitation && momentWords(now.limitation)}</span>
          </p>
        ) : (
          <p>
            <span className="font-semibold">{nameOf(now)}</span>, <span className="num">{secs(now.frame!)} s</span> in.{" "}
            <span className="text-fg-muted">
              <Hold
                more={
                  <>
                    <p>
                      Found by {foundBy(now.method)}
                      {give !== null && `, give or take ${give >= 0.1 ? give.toFixed(1) : give.toFixed(2)} s`}. How sure: {Math.round(now.confidence * 100)}%, an early figure.
                    </p>
                    {now.limitation && <p>{momentWords(now.limitation)}</p>}
                    {related.map((i) => (
                      <p key={`${i.a}-${i.b}`}>{momentWords(i.text)}</p>
                    ))}
                  </>
                }
              >
                {STATE[now.state]}
                {now.sources.length && now.state !== "corrected" ? ` from ${now.sources.map((s) => SOURCE[s] ?? s).join(" and ")}` : ""}
              </Hold>
            </span>
          </p>
        )}
      </div>
    </div>
  );
}
