import { LearnTheShot } from "@/components/home/shot-video";
import { Fold } from "@/components/common/fold";
import { BFD_BANDS } from "@/engine/backfoot-defs";
import { friendlyRange } from "@/engine/summary";
import type { Metric } from "@/engine/types";

// The back-foot defence (docs/11-back-foot-defence.md): what the shot is, with the coaching
// sources it comes from, and what Aline measures. Shown inside the guide's closed row.

export const BFD_SOURCES = [
  { name: "Sportplan, Back foot defence", href: "https://www.sportplan.net/drills/Cricket/Back-foot-batting/Back-Foot-Defence.jsp" },
  { name: "Sportplan, Defensive back stroke", href: "https://www.sportplan.net/drills/Cricket/Techniques/U12/Defensive-Back-stroke-XStraightBack2.jsp" },
  { name: "ESPNcricinfo coaching, Backfoot defence", href: "https://i.imgci.com/link_to_database/INTERACTIVE/COACHING/BATTING/BACKFOOT_DEFENCE.html" },
  { name: "Pitchero cricket academy, Backfoot defence", href: "https://www.pitchero.com/en_US/coaching/cricket/batting/training/backfoot-defence" },
];

export const BFD_PARTS: Array<[string, string]> = [
  ["Back foot", "Moves first: back and across toward the stumps, inside the line of the ball."],
  ["Front foot", "Slides back until it is alongside the back foot."],
  ["Head", "Stays forward and still, eyes level, over the line of the ball."],
  ["Body", "Tall and side-on to the bowler. Don't sink under the ball."],
  ["Front elbow and bat", "The elbow high, the full face of the bat straight down the pitch."],
  ["Contact", "Under the eyes, close to the body."],
  ["Hands", "Soft, so the bat gives. No follow-through: hold the position."],
];

/** A range in everyday words: a share of the batter's height, with its direction. */
const range = (id: string, [lo, hi]: readonly [number, number], axis: "forward" | "sideways" | null = null) =>
  friendlyRange({ id, unit: "× stature", decimals: 2, value: null, range: { lo, hi } as Metric["range"], inRange: null, axis: axis ?? undefined });

const MEASURED: Array<[string, string]> = [
  ["Back foot goes back", range("bfd_back_step", BFD_BANDS.backStep)],
  ["Front foot alongside", range("bfd_feet_gap", BFD_BANDS.feetGap)],
  ["Head, from the side", range("bfd_head", BFD_BANDS.head.forward, "forward")],
  ["Head, from the front", range("bfd_head", BFD_BANDS.head.sideways, "sideways")],
  ["Standing tall", `head drops no more than ${Math.round(BFD_BANDS.headDrop[1] * 100)}%`],
  ["Front elbow", range("bfd_elbow", BFD_BANDS.elbow)],
  ["Soft hands", `move no more than ${Math.round(BFD_BANDS.deadBat[1] * 100)}% after contact`],
];

export function BackFootGuide() {
  return (
    <div id="back-foot-steps" className="space-y-8">
      <p className="text-fg-muted">For a ball that is short, on the stumps and rising: too short to go forward to, too straight to leave.</p>
      <dl className="space-y-3">
        {BFD_PARTS.map(([k, v]) => (
          <div key={k}>
            <dt className="font-medium">{k}</dt>
            <dd className="text-fg-muted">{v}</dd>
          </div>
        ))}
      </dl>
      <LearnTheShot start="back" />
      <div className="border-t border-line">
        <Fold title="What Aline measures" hint="As a share of the batter's height">
          <dl className="divide-y divide-line">
            {MEASURED.map(([k, r]) => (
              <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5">
                <dt className="font-medium">{k}</dt>
                <dd className="text-fg-muted">{r}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-sm text-fg-subtle">Coaching ranges, still being tested. No published lab measurements of this shot were found.</p>
        </Fold>
        <Fold title="How Aline knows it" hint="Four things must all be seen">
          <p className="text-fg-muted">You didn&apos;t stride forward, you went back, you stayed tall, and the bat defended. A front-foot defence, a pull or a cut is called what it is, and isn&apos;t scored as a back-foot defence.</p>
        </Fold>
        <Fold title="Where this comes from" hint={`${BFD_SOURCES.length} coaching sources`}>
          <ul>
            {BFD_SOURCES.map((s) => (
              <li key={s.href}>
                <a className="inline-flex min-h-11 items-center underline underline-offset-4" href={s.href} rel="noopener noreferrer" target="_blank">{s.name}</a>
              </li>
            ))}
          </ul>
        </Fold>
      </div>
    </div>
  );
}
