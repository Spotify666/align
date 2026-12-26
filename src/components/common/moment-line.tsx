"use client";

import { useRef, type CSSProperties, type KeyboardEvent } from "react";

/**
 * The moments of a shot as points on one line, in the order they happen. The one being shown is
 * lit; pressing one stops there, and pressing it again lets the shot go on. The arrow keys move
 * along the line. A moment that wasn't found keeps its place, dotted. On the narrowest phones the names
 * are a little smaller, or "Downswing" runs into "Contact". For a reader with large letters on a phone
 * they don't fit beside each other at all: they go one under another.
 */
export function MomentLine({ moments, current, held, onPick, missing, ground = "bg-bg" }: { moments: readonly string[]; current: number | null; held: number | null; onPick: (i: number) => void; missing?: readonly boolean[]; ground?: string }) {
  const n = moments.length;
  const row = useRef<HTMLDivElement>(null);
  const onKeys = (e: KeyboardEvent) => {
    const buttons = [...(row.current?.querySelectorAll("button") ?? [])];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: n - 1 }[e.key];
    if (to === undefined || at < 0) return;
    e.preventDefault();
    const i = Math.max(0, Math.min(n - 1, to));
    if (i === at) return;
    buttons[i]!.focus();
    if (held !== i) onPick(i);
  };
  return (
    <div ref={row} role="group" aria-label="Moments of the shot" onKeyDown={onKeys} className="relative grid grid-cols-[repeat(var(--moments),minmax(0,1fr))] big:grid-cols-1" style={{ "--moments": n } as CSSProperties}>
      <span aria-hidden className="absolute top-[1.0625rem] h-px bg-line-strong big:hidden" style={{ left: `${50 / n}%`, right: `${50 / n}%` }} />
      {moments.map((name, i) => (
        <button key={name} type="button" aria-pressed={held === i} onClick={() => onPick(i)} className="group relative flex min-h-14 flex-col items-center gap-1.5 pt-2.5 big:min-h-[52px] big:flex-row big:gap-3 big:pt-0">
          <span
            aria-hidden
            className={`h-3.5 w-3.5 rounded-full border-2 transition-colors duration-150 ${current === i ? "border-brand bg-brand" : `border-line-strong ${ground} group-hover:border-fg-muted`} ${missing?.[i] ? "border-dotted" : ""}`}
          />
          <span className={`text-center text-[min(0.75rem,3.4vw)] leading-tight big:text-xs ${current === i ? "font-semibold text-fg" : missing?.[i] ? "text-fg-subtle group-hover:text-fg" : "text-fg-muted group-hover:text-fg"}`}>
            {name}
            {missing?.[i] && <span className="sr-only">, not found</span>}
          </span>
        </button>
      ))}
    </div>
  );
}
