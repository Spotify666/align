"use client";
// Progress: this shot against the batter's own earlier confirmed ones of the same kind, kept on
// this device. What moved comes first; what stayed the same is a tap further.

import Link from "next/link";
import type { BaselineComparison } from "@/engine/baseline";
import { THRESHOLDS } from "@/engine/registry";
import { friendlyValue } from "@/engine/summary";
import type { Metric } from "@/engine/types";
import { Part } from "./part";

const NEEDED = THRESHOLDS["baseline.min_deliveries"].value;
const steady = (b: BaselineComparison) => b.reading === "within your usual range";

export function ProgressSection({ baseline, metrics, numbers }: { baseline: BaselineComparison[]; metrics: Metric[]; numbers: boolean }) {
  const all = (
    <Link href="/progress" className="btn btn-ghost">Progress over time</Link>
  );
  if (!baseline.length)
    return (
      <div className="space-y-5">
        <p className="max-w-xl text-lg">Check {NEEDED} of this shot and every new one is compared with how you usually play it.</p>
        {all}
      </div>
    );
  const rows = baseline.map((b) => ({ b, m: metrics.find((x) => x.id === b.metricId) }));
  const changed = rows.filter((r) => !steady(r.b));
  const same = rows.filter((r) => steady(r.b));
  const list = (xs: typeof rows) => (
    <ul className="divide-y divide-line border-y border-line">
      {xs.map(({ b, m }) => (
        <li key={b.metricId} className="flex flex-wrap items-baseline justify-between gap-x-4 py-3">
          <span className="font-medium">{b.name}</span>
          <span className="text-sm text-fg-muted">
            {numbers && m ? `${friendlyValue(m)}, usually ${friendlyValue({ ...m, value: b.baselineMean })}` : b.reading}
          </span>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="max-w-2xl space-y-6">
      <section aria-labelledby="moved-h">
        <h3 id="moved-h" className="display text-2xl sm:text-3xl">{changed.length ? `${changed.length === 1 ? "One thing" : `${changed.length} things`} moved from your usual` : "The same as your usual"}</h3>
        {changed.length > 0 && <div className="mt-3">{list(changed)}</div>}
      </section>
      {same.length > 0 && (
        <div className="border-t border-line">
          <Part title={`${same.length} stayed the same`} hint="Within your own usual range">
            {list(same)}
          </Part>
        </div>
      )}
      {all}
    </div>
  );
}
