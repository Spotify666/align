"use client";
import { useId, useState, type CSSProperties, type ReactNode } from "react";

/**
 * One choice from a few, shown all at once: big enough for any thumb, and native radio buttons
 * underneath, so arrow keys and screen readers work as they expect.
 */
export function Pills<T extends string>({
  label,
  labelHidden = false,
  hint,
  options,
  value,
  onChange,
  columns = options.length,
  joined = false,
}: {
  label: ReactNode;
  /** Said to screen readers only, where the choices speak for themselves. */
  labelHidden?: boolean;
  /** A few words after the label ("optional"). */
  hint?: ReactNode;
  options: ReadonlyArray<{ id: T; label: string; /** In full, for screen readers, where the label is cut short. */ name?: string }>;
  value: T | null;
  onChange: (id: T) => void;
  /** At most this many side by side; fewer where the words need the room (large text, a small phone). */
  columns?: number;
  /** One small switch, its highlight gliding to the choice: for a few short choices that change what is being looked at. */
  joined?: boolean;
}) {
  const name = useId();
  // It glides only for a hand on it, never as the page settles on what was chosen before.
  const [used, setUsed] = useState(false);
  const on = options.findIndex((o) => o.id === value);
  return (
    <fieldset className="min-w-0">
      <legend className={labelHidden ? "sr-only" : "mb-2 text-sm font-semibold"}>
        {label}
        {hint && <span className="font-normal text-fg-subtle"> {hint}</span>}
      </legend>
      <div
        className={joined ? "switch" : "grid gap-2"}
        data-used={used || undefined}
        style={joined ? ({ "--n": options.length, "--on": on } as CSSProperties) : { gridTemplateColumns: `repeat(auto-fit, minmax(max(5.4rem, calc(100% / ${columns + 1} + 1px)), 1fr))` }}
      >
        {joined && on >= 0 && <span className="switch-thumb" aria-hidden />}
        {options.map((o) => (
          <label key={o.id} className={joined ? `switch-choice ${value === o.id ? "switch-on" : ""}` : `pill ${value === o.id ? "pill-on" : ""}`}>
            <input type="radio" className="sr-only" name={name} aria-label={o.name} checked={value === o.id} onChange={() => {
                setUsed(true);
                onChange(o.id);
              }} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
