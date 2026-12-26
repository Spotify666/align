import type { ReactNode } from "react";
import { Chevron } from "../icons";

/**
 * One closed row that opens where it is: a name, a few words on what is inside, and the rest
 * only when asked for. Used wherever a screen has more to offer than its one main action.
 * `as` makes the name a heading, on pages read section by section.
 */
export function Fold({ title, hint, children, id, open, onToggle, as: Name = "span" }: { title: ReactNode; hint?: ReactNode; children: ReactNode; id?: string; open?: boolean; onToggle?: (open: boolean) => void; as?: "span" | "h2" | "h3" }) {
  return (
    <details id={id} className="fold scroll-mt-20" open={open} onToggle={onToggle && ((e) => onToggle(e.currentTarget.open))}>
      <summary className="flex min-h-[4.25rem] items-center justify-between gap-4 py-3 big:gap-2">
        <div className="min-w-0">
          <Name className="block text-[min(1rem,9vw)] font-semibold">{title}</Name>
          {hint && <span className="mt-0.5 block text-sm text-fg-muted">{hint}</span>}
        </div>
        <Chevron size={20} className="fold-mark" />
      </summary>
      <div className="pb-7 pt-1">{children}</div>
    </details>
  );
}
