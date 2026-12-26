"use client";

import type { ReactNode } from "react";
import type { Metric } from "@/engine/types";
import type { BaselineComparison } from "@/engine/baseline";
import { plainReading } from "@/engine/plain";
import { friendlyRange, friendlyValue } from "@/engine/summary";
import { MEANS } from "@/lib/measure-words";
import { Chevron, Target } from "../icons";
import { frameOf } from "./checks";
import { Track, trackEnds } from "./track";

/** A value of this measure in everyday words: the same wording as the batter's own. */
const said = (m: Metric, value: number) => friendlyValue({ ...m, value });

/**
 * One measure: what it says, the number, and where it sits against its range. What it means,
 * why it matters and where the range comes from open on a tap.
 */
export function Measure({ m, baseline, onEvidence }: { m: Metric; baseline?: BaselineComparison; onEvidence?: (frame: number, metricId: string) => void }) {
  const taken = m.status !== "not_measured" && m.value !== null;
  const frame = frameOf(m);
  const reading = plainReading(m);
  const range = m.range ? ([m.range.lo, m.range.hi] as const) : null;
  const usual = baseline && Number.isFinite(baseline.baselineSd) ? ([baseline.baselineMean - baseline.baselineSd, baseline.baselineMean + baseline.baselineSd] as const) : null;
  const graded = m.inRange !== null;
  const [from, to] = taken ? trackEnds(m.value!, m.uncertainty ?? 0, graded ? range : null, usual) : [0, 1];
  return (
    <details id={`metric_${m.id}`} className="fold scroll-mt-24">
      <summary className="flex min-h-14 items-start gap-3 py-3.5">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
            <span className="font-semibold">{m.name}</span>
            <span className={`text-sm ${taken ? "num" : "text-fg-subtle"}`}>{taken ? friendlyValue(m) : "Not checked"}</span>
          </span>
          {taken && graded && reading !== m.name && <span className={`block text-sm ${m.inRange ? "text-fg-muted" : "font-medium text-brand"}`}>{reading}</span>}
          {taken && (graded || usual) && (
            <span className="mt-1.5 block">
              <Track from={from} to={to} value={m.value} give={m.uncertainty} range={graded ? range : null} usual={usual} inRange={m.inRange} />
            </span>
          )}
        </span>
        <Chevron size={18} className="fold-mark mt-1" />
      </summary>
      <div className="space-y-2.5 pb-6 text-fg-muted">
        {!taken && <p>{m.reason ?? "This recording couldn't show it."}</p>}
        {taken && graded && range && (
          <p>
            Aim for <span className="text-fg">{friendlyRange(m)}</span>.
          </p>
        )}
        {taken && !graded && <p>Seen, not graded{m.status === "estimated" ? ": it is an estimate from this camera" : ""}.</p>}
        {taken && baseline && (
          <p>
            Your usual is {said(m, baseline.baselineMean)}. This one is {baseline.reading}.
          </p>
        )}
        <p>{MEANS[m.id] ?? m.meaning}</p>
        <p>{m.relevance}</p>
        {m.range && <p className="text-sm text-fg-subtle">Where the range comes from: {m.range.source}</p>}
        {taken && frame !== null && onEvidence && (
          <button type="button" onClick={() => onEvidence(frame, m.id)} className="btn btn-ghost">
            <Target size={16} /> Show me
          </button>
        )}
      </div>
    </details>
  );
}

/** A list of measures under one heading. */
export function MeasureList({ children }: { children: ReactNode }) {
  return <div className="border-t border-line">{children}</div>;
}
