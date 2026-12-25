"use client";

/**
 * The moments of a shot as points on one line, in the order they happen. The one being shown is
 * lit; pressing one stops there, and pressing it again lets the shot go on.
 */
export function MomentLine({ moments, current, held, onPick, ground = "bg-bg" }: { moments: readonly string[]; current: number | null; held: number | null; onPick: (i: number) => void; ground?: string }) {
  const n = moments.length;
  return (
    <div role="group" aria-label="Moments of the shot" className="relative grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
      <span aria-hidden className="absolute top-[1.0625rem] h-px bg-line-strong" style={{ left: `${50 / n}%`, right: `${50 / n}%` }} />
      {moments.map((name, i) => (
        <button key={name} type="button" aria-pressed={held === i} onClick={() => onPick(i)} className="group relative flex min-h-14 flex-col items-center gap-1.5 pt-2.5">
          <span aria-hidden className={`h-3.5 w-3.5 rounded-full border-2 transition-colors duration-150 ${current === i ? "border-brand bg-brand" : `border-line-strong ${ground} group-hover:border-fg-muted`}`} />
          <span className={`text-center text-xs leading-tight ${current === i ? "font-semibold text-fg" : "text-fg-muted group-hover:text-fg"}`}>{name}</span>
        </button>
      ))}
    </div>
  );
}
