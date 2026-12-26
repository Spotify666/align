import type { ReactNode } from "react";
import { TracedStill } from "@/components/common/traced-still";
import { TRACED } from "@/lib/traced-batter";

/**
 * The top of "Check your shot": what to film, shown rather than explained (the whole batter,
 * side-on, inside the picture). Also drawn by the server while the rest of the page arrives, so
 * the screen is there at once and nothing moves when it becomes ready.
 */
export function CheckIntro({ title = "Check your shot", children, says }: { title?: string; says: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="display text-[min(2.4rem,15vw)] sm:text-5xl">{title}</h1>
        <p className="mt-2 text-lg leading-snug text-fg-muted">{says}</p>
      </div>
      <FramingPicture />
      {children}
    </div>
  );
}

/** The traced batter inside a camera's corner marks: head to feet, with room round them. */
function FramingPicture() {
  const [x, y, w, h] = [60, 92, 880, 660];
  const arm = 54;
  const corner = (cx: number, cy: number, dx: number, dy: number) => `M${cx + dx * arm} ${cy}H${cx}V${cy + dy * arm}`;
  return (
    <svg viewBox={`${x} ${y} ${w} ${h}`} role="img" aria-label="A batter filmed from the side: the whole body inside the picture, head to feet." className="mx-auto block h-[13.5rem] w-full sm:h-64">
      <path d={`M${x + 40} ${TRACED.ground}H${x + w - 40}`} stroke="var(--line-strong)" strokeWidth="2" />
      <TracedStill ground="var(--bg)" line={false} />
      <path
        d={[corner(x + 6, y + 6, 1, 1), corner(x + w - 6, y + 6, -1, 1), corner(x + 6, y + h - 6, 1, -1), corner(x + w - 6, y + h - 6, -1, -1)].join("")}
        fill="none"
        stroke="var(--fg-subtle)"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
