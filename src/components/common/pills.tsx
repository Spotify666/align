import { useId, type ReactNode } from "react";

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
}: {
  label: ReactNode;
  /** Said to screen readers only, where the choices speak for themselves. */
  labelHidden?: boolean;
  /** A few words after the label ("optional"). */
  hint?: ReactNode;
  options: ReadonlyArray<{ id: T; label: string }>;
  value: T | null;
  onChange: (id: T) => void;
  /** At most this many side by side; fewer where the words need the room (large text, a small phone). */
  columns?: number;
}) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className={labelHidden ? "sr-only" : "mb-2 text-sm font-semibold"}>
        {label}
        {hint && <span className="font-normal text-fg-subtle"> {hint}</span>}
      </legend>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(max(5.4rem, calc(100% / ${columns + 1} + 1px)), 1fr))` }}>
        {options.map((o) => (
          <label key={o.id} className={`pill ${value === o.id ? "pill-on" : ""}`}>
            <input type="radio" className="sr-only" name={name} checked={value === o.id} onChange={() => onChange(o.id)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
