// One check, shot after shot, as a child reads it: a tick where it was good, a mark where it needs
// work, the newest on the right. No axis, no band, no number (lib/age-view.ts, under 13).

import Link from "next/link";
import { plainReading } from "@/engine/plain";
import type { Trend } from "@/lib/trends";
import { Chevron } from "../icons";
import { Mark } from "../report/checks";

/** As many as fit across the smallest phone. */
const FIT = 8;

export function Ticks({ t, open }: { t: Trend; /** Where a shot's report is; null for the example, which has none. */ open: ((id: string) => string) | null }) {
  const last = t.points.at(-1)!;
  return (
    <li className="py-3.5">
      <h3 className="font-semibold">{t.name}</h3>
      <ol className="mt-2 flex flex-wrap items-center gap-2" aria-label="Your shots, oldest first">
        {t.points.slice(-FIT).map((p) => (
          <li key={p.id} className={p === last ? "rounded-full outline-2 outline-offset-2 outline-fg" : ""}>
            <Mark ok={p.metric.inRange} />
          </li>
        ))}
      </ol>
      {t.inRange === false && (
        <p className="mt-2 flex min-h-11 flex-wrap items-center justify-between gap-x-4 text-fg-muted">
          <span>Last time: {plainReading(last.metric).toLowerCase()}.</span>
          {open && (
            <Link href={open(last.id)} className="-ml-1 inline-flex min-h-11 items-center gap-1 px-1 text-fg hover:underline">
              See that shot <Chevron size={16} />
            </Link>
          )}
        </p>
      )}
    </li>
  );
}
