"use client";
// One measure, shot after shot: a dot for each shot on the bar it should be in, joined in order.
// Moving along it (a finger, a mouse or the arrow keys) reads out each shot in words and opens it.
// The words above always say what the picked dot shows, so the drawing is never the only way to
// know.

import Link from "next/link";
import { useState } from "react";
import { plainReading } from "@/engine/plain";
import { friendlyRange, friendlyValue } from "@/engine/summary";
import type { Trend } from "@/lib/trends";
import { Scrub, THUMB } from "../common/scrub";
import { Chevron } from "../icons";

const H = 96;
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

export function TrendChart({ t, numbers, open }: { t: Trend; /** Off at the simple reading level: words only. */ numbers: boolean; /** Where a shot's report is; null for the example, which has none. */ open: ((id: string) => string) | null }) {
  const lastAt = t.points.length - 1;
  const [at, setAt] = useState(lastAt);
  const p = t.points[Math.min(at, lastAt)]!;
  const say = (m: typeof p.metric) => (numbers ? friendlyValue(m) : plainReading(m));

  const all = [...t.points.flatMap(({ metric: m }) => [m.value! - (m.uncertainty ?? 0), m.value! + (m.uncertainty ?? 0)]), ...(t.range ?? []), ...(t.usual ?? [])];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const room = (hi - lo || 1) * 0.08;
  // Shares of the drawing, from the top and from the left.
  const y = (v: number) => (1 - (v - lo + room) / (hi - lo + 2 * room)) * 100;
  const x = (i: number) => (i / lastAt) * 100;
  const band = ([a, b]: readonly [number, number]) => ({ top: `${y(b)}%`, height: `${y(a) - y(b)}%` });

  return (
    <figure>
      <figcaption>
        <h3 className="font-semibold">{t.name}</h3>
        <p className="num mt-0.5 text-lg" aria-live="polite">
          {say(p.metric)}
        </p>
        {numbers && t.range && <p className="text-sm text-fg-muted">Aim for {friendlyRange(p.metric)}</p>}
      </figcaption>
      <div className="relative mt-3 rounded-lg has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand" style={{ height: H }}>
        {t.range && <span aria-hidden className="absolute inset-x-0 rounded-lg bg-fg/12" style={band(t.range)} />}
        {t.usual && <span aria-hidden className="absolute inset-x-0 rounded-lg border border-dashed border-fg-subtle" style={band(t.usual)} />}
        {/* The dots sit under the slider's own thumb positions, so what is touched is what is read. */}
        <span aria-hidden className="absolute inset-y-0" style={{ left: THUMB / 2, right: THUMB / 2 }}>
          <span className="absolute inset-y-0 w-px bg-brand" style={{ left: `${x(at)}%` }} />
          <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polyline points={t.points.map((q, i) => `${x(i)},${y(q.metric.value!)}`).join(" ")} fill="none" stroke="var(--fg-muted)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {t.points.map((q, i) => (
            <span
              key={q.id}
              className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-bg ${i === at ? "h-4.5 w-4.5" : "h-3 w-3"} ${q.metric.inRange === false ? "bg-brand" : q.metric.inRange ? "bg-ok" : "bg-fg"}`}
              style={{ left: `${x(i)}%`, top: `${y(q.metric.value!)}%` }}
            />
          ))}
        </span>
        <Scrub className="absolute inset-0 !h-full opacity-0" value={at} max={lastAt} onPick={setAt} aria-label={`${t.name}, shot by shot`} aria-valuetext={`${day(p.date)}: ${say(p.metric)}`} />
      </div>
      <p className="mt-1 flex min-h-11 items-center justify-between gap-3 text-sm text-fg-muted">
        <span>
          {day(p.date)}
          {at === lastAt ? ", the latest" : ""}
        </span>
        {open && (
          <Link href={open(p.id)} className="-mr-1 inline-flex min-h-11 items-center gap-1 px-1 text-fg hover:underline">
            See this shot <Chevron size={16} />
          </Link>
        )}
      </p>
    </figure>
  );
}
