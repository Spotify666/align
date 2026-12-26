import type { ReactNode } from "react";
import { Track } from "./track";

/** A time in seconds, as report screens say it: 150 → "0.15 s". */
export const secs = (ms: number) => `${Number((Math.abs(ms) / 1000).toFixed(2))} s`;

export interface PlacedRow {
  id: string;
  name: string;
  /** Where it was, in words. */
  words: string;
  value: number;
  range?: readonly [number, number] | null;
  inRange: boolean | null;
}

/**
 * Several things placed on one scale, one line running down through all of them (the front foot,
 * or the moment of contact): what it was, where it was in words, and the picture under it.
 */
export function Placement({ label, rows, from, to, ends }: { label: string; rows: PlacedRow[]; from: number; to: number; ends: readonly [string, string] }) {
  return (
    <div>
      <ul aria-label={label} className="space-y-3">
        {rows.map((r) => (
          <li key={r.id}>
            <span className="flex flex-wrap items-baseline justify-between gap-x-4">
              <span className="font-semibold">{r.name}</span>
              <span className={`text-sm ${r.inRange === false ? "font-medium text-brand" : "text-fg-muted"}`}>{r.words}</span>
            </span>
            <Track from={from} to={to} value={r.value} range={r.range} mark={0} tall inRange={r.inRange} />
          </li>
        ))}
      </ul>
      <p aria-hidden className="mt-1 flex justify-between gap-4 text-xs text-fg-subtle">
        <span>{ends[0]}</span>
        <span>{ends[1]}</span>
      </p>
    </div>
  );
}

/** When each part of the body got there, either side of contact. */
export function Arrivals({ label, rows, moment }: { label: string; rows: Array<{ id: string; name: string; ms: number | null; why?: string }>; moment: "contact" | "set" }) {
  const seen = rows.filter((r): r is typeof r & { ms: number } => r.ms !== null);
  if (seen.length < 2) return <TimingUnread />;
  const from = Math.min(-400, ...seen.map((r) => r.ms - 60));
  const to = Math.max(200, ...seen.map((r) => r.ms + 60));
  const what = moment === "contact" ? "contact" : "being set";
  const words = (ms: number) => (Math.round(ms / 10) === 0 ? `at ${moment === "contact" ? "contact" : "the same time"}` : `${secs(ms)} ${ms < 0 ? "before" : "after"}`);
  return (
    <div className="space-y-3">
      <Placement
        label={label}
        from={from}
        to={to}
        ends={[`before ${what}`, "after"]}
        // Later than a blink after contact: still arriving when the ball did.
        rows={seen.map((r) => ({ id: r.id, name: r.name, words: words(r.ms), value: r.ms, inRange: moment === "contact" && r.ms > 70 ? false : null }))}
      />
      {rows.filter((r) => r.ms === null && r.why).map((r) => (
        <p key={r.id} className="text-sm text-fg-subtle">
          {r.name}: {r.why}.
        </p>
      ))}
    </div>
  );
}

export function TimingUnread() {
  return <p className="text-fg-muted">Timing couldn&apos;t be read on this clip: the camera zoomed, or there are too few pictures a second.</p>;
}

/** A named fact in one line: what it is, then what it was. */
export function Fact({ name, inRange, children }: { name: string; inRange?: boolean | null; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5">
      <dt className="font-semibold">{name}</dt>
      <dd className={`text-sm ${inRange === false ? "font-medium text-brand" : "text-fg-muted"}`}>{children}</dd>
    </div>
  );
}
