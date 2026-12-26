/**
 * One line with a value on it: the range to aim for as a bar, the batter as a dot, and their own
 * usual as an outline when there is one. Every measure in a report is drawn this way, so it is
 * learned once. The words beside it always say the same thing, so the picture itself is hidden
 * from screen readers and never the only place something is said.
 */
export function Track({
  from,
  to,
  value,
  give,
  range,
  usual,
  mark,
  inRange,
  tall = false,
}: {
  /** The ends of the line, in the measure's own unit. */
  from: number;
  to: number;
  value: number | null;
  /** How far the value could be off, either way. */
  give?: number | null;
  range?: readonly [number, number] | null;
  usual?: readonly [number, number] | null;
  /** A line across it: the front foot, or the moment the bat meets the ball. */
  mark?: number | null;
  inRange: boolean | null;
  /** The mark runs into the rows above and below, so several read as one chart. */
  tall?: boolean;
}) {
  const at = (v: number) => Math.min(100, Math.max(0, ((v - from) / (to - from || 1)) * 100));
  const span = ([a, b]: readonly [number, number]) => ({ left: `${at(a)}%`, width: `${Math.max(0.8, at(b) - at(a))}%` });
  return (
    <span aria-hidden className="relative mx-2 block h-6">
      <span className="absolute inset-x-0 top-1/2 h-px bg-line-strong" />
      {range && <span className="absolute top-1/2 h-2.5 -translate-y-1/2 rounded-full bg-fg/20" style={span(range)} />}
      {usual && <span className="absolute top-1/2 h-4.5 -translate-y-1/2 rounded-full border border-dashed border-fg-subtle" style={span(usual)} />}
      {mark != null && <span className={`absolute w-px bg-fg-subtle ${tall ? "-inset-y-2" : "inset-y-0"}`} style={{ left: `${at(mark)}%` }} />}
      {value !== null && !!give && <span className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-fg" style={span([value - give, value + give])} />}
      {value !== null && (
        <span
          className={`absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-bg ${inRange === false ? "bg-brand" : inRange ? "bg-ok" : "bg-fg"}`}
          style={{ left: `${at(value)}%` }}
        />
      )}
    </span>
  );
}

/** The ends of a line that shows a value, its range and the batter's usual, with room either side. */
export function trackEnds(value: number, give: number, range: readonly [number, number] | null, usual: readonly [number, number] | null): [number, number] {
  const pts = [value - give, value + give, ...(range ?? []), ...(usual ?? [])];
  const lo = Math.min(...pts);
  const hi = Math.max(...pts);
  const pad = (hi - lo || Math.abs(value) || 1) * 0.2;
  return [lo - pad, hi + pad];
}

/** What the dot, the bar and the outline are, once per screen. */
export function TrackKey({ usual = false }: { usual?: boolean }) {
  return (
    <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-fg-muted">
      <span className="inline-flex items-center gap-2"><span aria-hidden className="h-3 w-3 rounded-full bg-ok" /> you</span>
      <span className="inline-flex items-center gap-2"><span aria-hidden className="h-3 w-3 rounded-full bg-brand" /> you, to fix</span>
      <span className="inline-flex items-center gap-2"><span aria-hidden className="h-2.5 w-7 rounded-full bg-fg/20" /> where to be</span>
      {usual && <span className="inline-flex items-center gap-2"><span aria-hidden className="h-3.5 w-7 rounded-full border border-dashed border-fg-subtle" /> your usual</span>}
    </p>
  );
}
