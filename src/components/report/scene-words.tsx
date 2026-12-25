"use client";
// The 3D views in words: what was seen at each moment, and how this shot moved from an earlier one.
// The same as the picture, for a screen reader or anyone who would rather read it.

import { friendlyValue } from "@/engine/summary";
import { J, type AnalysisPayload, type CaptureObservation } from "@/engine/types";
import { EVENT_LABEL, SEEN_MIN, SURE_MIN } from "@/lib/viz";
import { Fold } from "../common/fold";
import type { CompareReference } from "./evidence-viewer";

const listed = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** At each moment of the shot, which parts were seen. Every measure leaves the unsure ones out; the figure has a body all the same. */
export function SceneInWords({ obs, payload, front }: { obs: CaptureObservation; payload: AnalysisPayload; front: "left" | "right" }) {
  const t0 = obs.t[0] ?? 0;
  const moments = payload.events.filter((e) => EVENT_LABEL[e.type]).sort((a, b) => a.frame - b.frame);
  if (!moments.length) return null;
  const conf = (f: number, j: keyof typeof J) => obs.body[f]?.[J[j]]?.[2] ?? 0;
  const side = (part: string) => `${front}_${part}` as keyof typeof J;
  const other = front === "left" ? "right" : "left";
  const parts: Array<{ name: string; at: (f: number) => number }> = [
    { name: "head", at: (f) => conf(f, "nose") },
    { name: "front shoulder", at: (f) => conf(f, side("shoulder")) },
    { name: "front knee", at: (f) => conf(f, side("knee")) },
    { name: "front foot", at: (f) => conf(f, side("ankle")) },
    { name: "hands", at: (f) => Math.min(conf(f, side("wrist")), conf(f, `${other}_wrist` as keyof typeof J)) },
    { name: "bat", at: (f) => (obs.bat.handle[f] && obs.bat.toe[f] ? 1 : 0) },
    { name: "ball", at: (f) => (obs.ball.points[f] ? 1 : 0) },
  ];
  return (
    <div className="border-t border-line">
      <Fold title="The 3D view in words" hint="What was seen at each moment">
        <ul className="space-y-4">
          {moments.map((e) => {
            const seen = parts.filter((x) => x.at(e.frame) >= SURE_MIN).map((x) => x.name);
            const unsure = parts.filter((x) => x.at(e.frame) >= SEEN_MIN && x.at(e.frame) < SURE_MIN).map((x) => x.name);
            const not = parts.filter((x) => x.at(e.frame) < SEEN_MIN).map((x) => x.name);
            return (
              <li key={e.id}>
                <span className="font-semibold">{EVENT_LABEL[e.type]}</span>, <span className="num">{(((obs.t[e.frame] ?? t0) - t0) / 1000).toFixed(2)} s</span> in.{" "}
                <span className="text-fg-muted">
                  {seen.length ? `Seen: ${listed(seen)}. ` : ""}
                  {unsure.length ? `Unsure, so not measured: ${listed(unsure)}. ` : ""}
                  {not.length ? `Not seen: ${listed(not)}.` : ""}
                </span>
              </li>
            );
          })}
        </ul>
      </Fold>
    </div>
  );
}

const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

/** What Compare shows, and how this shot's checks moved since the earlier one: furthest from right first. */
export function CompareNote({ payload, reference }: { payload: AnalysisPayload; reference: CompareReference }) {
  const earlier = new Map(reference.payload.metrics.map((m) => [m.id, m]));
  const rows = payload.metrics
    .filter((m) => m.status === "measured" && m.inRange !== null && typeof m.value === "number" && m.range)
    .flatMap((m) => {
      const e = earlier.get(m.id);
      if (!e || e.status !== "measured" || typeof e.value !== "number" || e.inRange === null || !m.range) return [];
      const off = (v: number) => (v < m.range!.lo ? m.range!.lo - v : v > m.range!.hi ? v - m.range!.hi : 0);
      const now = off(m.value as number);
      const then = off(e.value);
      const span = Math.max(1e-9, m.range.hi - m.range.lo);
      const change = Math.abs(now - then) < span * 0.05 ? "About the same" : now < then ? "Closer" : "Further off";
      return [{ m, e, change, worse: now - then }];
    })
    .sort((a, b) => b.worse - a.worse)
    .slice(0, 5);
  const day = when(reference.recordedAt);
  return (
    <div>
      <p>Both shots, together at contact, feet over feet. The faint batter is your earlier shot{day && ` from ${day}`}.</p>
      {rows.length > 0 ? (
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {rows.map(({ m, e, change }) => (
            <li key={m.id} className="py-3">
              <span className="block font-medium">{m.name}</span>
              <span className="block text-sm text-fg-muted">
                {change}: {friendlyValue(e)} then, {friendlyValue(m)} now
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-fg-muted">No check was read in both shots, so only the movement can be compared.</p>
      )}
    </div>
  );
}
