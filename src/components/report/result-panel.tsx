"use client";

import { useEffect, useState } from "react";
import type { AnalysisResult } from "@/engine/result";
import { contactSensitivity, type ContactSensitivity } from "@/engine/sensitivity";
import type { AnalysisPayload, CaptureObservation } from "@/engine/types";
import { SHOT_DISPLAY } from "@/engine/classify";
import { plainWords } from "@/lib/display-text";
import { EVENT_LABEL } from "@/lib/viz";

const OUTCOME: Record<AnalysisResult["action"]["outcome"], (name: string) => string> = {
  accepted: (n) => `Confirmed as a ${n}, so it was graded.`,
  recognised_other_supported: () => "Looks like the other shot Aline grades. It wasn't graded as this one.",
  recognised_unsupported: () => "Another shot, which Aline doesn't grade yet. Nothing was graded.",
  unknown_action: () => "Not a movement Aline recognises as this shot. Nothing was graded.",
  ambiguous: () => "The movement fits more than one shot. Nothing was graded.",
  insufficient_evidence: () => "Not enough was seen to decide the shot. Nothing was graded.",
  capture_failed: () => "The recording couldn't be read.",
};

const pct = (x: number | null | undefined) => (x === null || x === undefined ? "not assessed" : `${Math.round(x * 100)}%`);

/**
 * How sure each layer of the analysis is, kept apart: a clear recording doesn't make the shot
 * certain, and a certain shot doesn't make every measure certain. Also what was not claimed.
 */
export function ResultPanel({ result: r, payload, obs, said = null }: { result: AnalysisResult; payload?: AnalysisPayload; obs?: CaptureObservation; said?: "right" | "left" | null }) {
  // Would the answer be the same with contact a moment earlier or later? Worked out after the
  // page has drawn (two more runs of the analysis), so opening a report never waits on it.
  const [steady, setSteady] = useState<ContactSensitivity | null>(null);
  useEffect(() => {
    if (!payload || !obs) return;
    const t = setTimeout(() => {
      try {
        setSteady(contactSensitivity(obs, payload, r));
      } catch {
        setSteady(null);
      }
    }, 0);
    return () => clearTimeout(t);
  }, [payload, obs, r]);
  const found = r.events.filter((e) => e.state !== "missing");
  const shaky = found.filter((e) => e.stable === false || e.state === "inferred");
  const m = r.confidence.metrics;
  // The clip decides which foot is the front one; where that isn't what the batter said, both are told.
  const side = payload?.handedness && said && payload.handedness !== said ? ` It reads as a ${payload.handedness}-hander's shot and was measured so; you said ${said}-handed.` : "";
  const rows: Array<[string, string, string]> = [
    ["The recording", pct(r.confidence.capture), r.capture.timebase?.issues[0] ?? (r.capture.status === "pass" ? "Every check on it passed." : "See The recording, below.")],
    ["The batter", pct(r.confidence.subject), `Followed in ${Math.round(r.subject.bodyCoverage * 100)}% of the pictures.${r.subject.viewNote ? ` ${r.subject.viewNote}` : ""}${side}`],
    ["The shot", pct(r.confidence.action), r.action.probability === null ? "No shot was named." : `${r.action.display ?? "A shot"}${r.action.basis === "body_only" ? ", from the body alone" : ""}. An early figure.`],
    [
      "Its moments",
      r.confidence.events ? `${found.length} of ${r.events.length}` : "none",
      r.confidence.events ? (shaky.length ? `Approximate: ${shaky.map((e) => (EVENT_LABEL[e.type] ?? e.label).toLowerCase()).join(", ")}.` : "Each one seen directly.") : "None looked for in this result.",
    ],
    ["The measures", m ? `${m.measured} of ${m.measured + m.withheld}` : "none", m?.withheld ? "The rest weren't claimed." : m ? "All reported." : "None reported."],
  ];
  if (steady)
    rows.push([
      "The answer",
      steady.holds ? "steady" : "borderline",
      steady.holds
        ? "The same wherever contact falls within how sure its timing is."
        : `Contact a moment earlier or later (about ${steady.bandS} s) would change it. Tap the ball and the bat on a few frames to pin it down.`,
    ]);
  // "Plant timing" is the engine's name for a moment it didn't find: say which one, in the report's own words.
  const claimed = (claim: string) => {
    const e = r.events.find((x) => claim === `${x.label} timing`);
    return e ? `When: ${(EVENT_LABEL[e.type] ?? e.label).toLowerCase()}` : claim;
  };
  const alts = r.action.alternatives.filter((a) => a.label !== "unknown").slice(0, 3);
  return (
    <div className="max-w-2xl space-y-6">
      <p>{OUTCOME[r.action.outcome](r.category.name)}</p>
      <dl className="divide-y divide-line border-y border-line">
        {rows.map(([name, value, note]) => (
          <div key={name} className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 py-3">
            <dt className="font-medium">{name}</dt>
            <dd className="num">{value}</dd>
            <dd className="col-span-2 text-sm text-fg-muted">{note}</dd>
          </div>
        ))}
      </dl>
      {alts.length > 1 && <p className="text-fg-muted">Shots considered: {alts.map((a) => `${SHOT_DISPLAY[a.label].toLowerCase()} ${Math.round(a.probability * 100)}%`).join(", ")}.</p>}
      {r.withheld.length > 0 && (
        <section>
          <h4 className="font-semibold">Not claimed</h4>
          <ul className="mt-2 space-y-2">
            {r.withheld.map((w) => (
              <li key={w.claim}>
                {claimed(w.claim)}. <span className="text-fg-muted">{plainWords(w.reason)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
