import { Fragment } from "react";
import { TRACED } from "@/lib/traced-batter";

/** The traced line's width, in the picture's units, and the margins cleared round what is redrawn. */
export const TRACED_INK = 3.2;
export const TRACED_MARGIN = { e: 34, f: 8 } as const;
export type HandStep = readonly [op: string, d: string];

/**
 * The real batter at contact, traced from a clip (`scripts/trace`): the shapes only, to sit
 * inside an <svg> in the tracing's own units (`TRACED.width` by `TRACED.height`). `ground` is the
 * colour behind it, which clears what the bat, gloves and forearms pass in front of.
 */
export function TracedStill({ ground, line = true }: { ground: string; line?: boolean }) {
  const l = TRACED.stillLine;
  const points = Array.from({ length: l.length / 2 }, (_, i) => [l[i * 2]!, l[i * 2 + 1]!] as const);
  return (
    <>
      <path d={TRACED.still} fill="var(--fg)" fillRule="evenodd" />
      <g strokeLinejoin="round" strokeLinecap="round">
        {(TRACED.stillHands as readonly HandStep[]).map(([op, d], i) =>
          op === "l" ? (
            <path key={i} d={d} fill="none" stroke="var(--fg)" strokeWidth={TRACED_INK} />
          ) : op === "o" ? (
            <Fragment key={i}>
              <path d={d} fill="none" stroke="var(--fg)" strokeWidth={TRACED_INK * 2} />
              <path d={d} fill={ground} />
            </Fragment>
          ) : (
            <path key={i} d={d} fill={ground} stroke={ground} strokeWidth={TRACED_MARGIN[op as "e" | "f"]} />
          ),
        )}
      </g>
      {line && (
        <>
          <polyline points={points.map((p) => p.join(",")).join(" ")} fill="none" stroke="var(--brand)" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
          {points.map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="6" fill="var(--brand)" />
          ))}
        </>
      )}
    </>
  );
}
