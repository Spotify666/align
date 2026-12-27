import type { ReactNode } from "react";
import { HOME_VIEW } from "@/lib/motion/moving";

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

/** The batter inside a camera's corner marks: head to feet, with room round them. */
function FramingPicture() {
  const [w, h, arm, m] = [440, 330, 27, 3];
  const { W, H, groundY } = HOME_VIEW;
  const k = (h * 0.86) / H;
  const corner = (cx: number, cy: number, dx: number, dy: number) => `M${cx + dx * arm} ${cy}H${cx}V${cy + dy * arm}`;
  return (
    <div role="img" aria-label="A batter filmed from the side: the whole body inside the picture, head to feet." className="relative mx-auto h-[13.5rem] sm:h-64" style={{ aspectRatio: `${w} / ${h}`, maxWidth: "100%" }}>
      <div className="batter-still absolute inset-x-0 top-[5%] mx-auto h-[86%]" style={{ aspectRatio: `${W} / ${H}` }} />
      <svg viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 h-full w-full" aria-hidden focusable="false">
        <path d={`M30 ${(h * 0.05 + groundY * k).toFixed(1)}H${w - 30}`} stroke="var(--line-strong)" />
        <path
          d={[corner(m, m, 1, 1), corner(w - m, m, -1, 1), corner(m, h - m, 1, -1), corner(w - m, h - m, -1, -1)].join("")}
          fill="none"
          stroke="var(--fg-subtle)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
