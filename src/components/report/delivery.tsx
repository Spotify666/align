import { THRESHOLDS } from "@/engine/registry";
import { friendlyValue } from "@/engine/summary";
import type { AnalysisPayload, DeliveryContext } from "@/engine/types";
import { Target } from "../icons";
import { Mark } from "./checks";
import { Track } from "./track";

/** The ball in a few words: "Full length, about 4.8 m from your stumps". */
export function deliveryTitle(d: DeliveryContext): string {
  const length = d.lengthLabel && d.lengthLabel !== "uncertain" ? `${d.lengthLabel[0]!.toUpperCase()}${d.lengthLabel.slice(1)} length` : "Length unclear";
  return d.bounceDistanceM === null ? length : `${length}, bounced about ${d.bounceDistanceM.toFixed(1)} m from your stumps`;
}

/** Where the ball bounced, on the pitch from the batter's stumps. */
export function Delivery({ d, onSeek }: { d: DeliveryContext; onSeek?: () => void }) {
  const good = [THRESHOLDS["delivery.full_good_boundary_m"].value, THRESHOLDS["delivery.good_short_boundary_m"].value] as const;
  const height = d.heightAtBatterM !== null ? `${d.heightAtBatterM.toFixed(2)} m up` : d.heightAtBatterRel !== null ? `${Math.round(d.heightAtBatterRel * 100)}% of your height up` : null;
  return (
    <div className="max-w-xl space-y-4">
      {d.bounceDistanceM !== null && (
        <div>
          <Track from={0} to={12} value={d.bounceDistanceM} give={d.bounceUncertaintyM} range={good} inRange={null} />
          <p aria-hidden className="mt-1 flex justify-between text-xs text-fg-subtle">
            <span>your stumps</span>
            <span>12 m</span>
          </p>
        </div>
      )}
      <p className="text-fg-muted">
        {d.bounceDistanceM !== null && `Within about ${(d.bounceUncertaintyM ?? 0).toFixed(1)} m either way. `}
        {height && `It reached you ${height}. `}
        The bar is a good length for quicker bowling, {good[0]} to {good[1]} m from the stumps.
      </p>
      {onSeek && (
        <button type="button" onClick={onSeek} className="btn btn-ghost">
          <Target size={16} /> See the bounce
        </button>
      )}
    </div>
  );
}

/** Several photos of one shot: what each showed. */
export function PhotoSet({ photos, onSeek }: { photos: NonNullable<AnalysisPayload["photo_set"]>; onSeek: (frame: number) => void }) {
  return (
    <ol className="space-y-6">
      {photos.map((ph) => (
        <li key={ph.frame}>
          <button type="button" onClick={() => onSeek(ph.frame)} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
            Photo {ph.frame + 1}
            {ph.phase ? `: ${ph.phase}` : ""}
          </button>
          <ul className="divide-y divide-line border-y border-line">
            {ph.observations.map((m) => (
              <li key={m.id} className="flex items-center gap-3.5 py-2.5">
                <Mark ok={m.inRange} />
                <span className="min-w-0 flex-1">{m.name}</span>
                <span className="text-right text-sm text-fg-muted">{m.value === null ? "Not seen" : friendlyValue(m)}</span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
