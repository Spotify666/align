// A batter's shots over time, one measure at a time: what the Progress page draws. Only confirmed
// shots of one defence, oldest first. The line is read along the pitch side-on and sideways from
// either end, so the two never share a chart: a trend follows the latest shot's camera position.

import type { Baseline } from "@/engine/baseline";
import type { Metric, TargetShot } from "@/engine/types";

/** The measures worth following for each defence, the most telling first. */
export const FOLLOWED: Record<TargetShot, readonly string[]> = {
  front_foot_defence: ["line_head", "line_shoulder", "line_knee", "line_held", "sync_spread", "stride_length", "front_knee_flexion", "weight_forward"],
  back_foot_defence: ["bfd_back_step", "bfd_feet_gap", "bfd_head", "bfd_tall", "bfd_elbow", "bfd_hands_eyes", "bfd_dead_bat", "bfd_back_first"],
};

/** One confirmed shot: when, and what was read on it. */
export interface TrendShot {
  id: string;
  date: string;
  metrics: Metric[];
}

export interface TrendPoint {
  id: string;
  date: string;
  metric: Metric;
}

export interface Trend {
  id: string;
  name: string;
  points: TrendPoint[];
  /** Where to be, in the same direction as the points. */
  range: readonly [number, number] | null;
  /** The batter's own usual, once there are enough shots for one. */
  usual: readonly [number, number] | null;
  /** Whether the latest shot was where it should be (null: not graded). */
  inRange: boolean | null;
}

/** The latest this many shots: more than that is a haze of dots on a phone. */
export const SHOWN = 20;

/** `shots`: confirmed ones of one defence, oldest first. A measure read only once has no trend yet. */
export function trends(shots: readonly TrendShot[], shot: TargetShot, usual: Baseline | null): Trend[] {
  return FOLLOWED[shot].flatMap((id) => {
    const read = shots.flatMap((s) => {
      const m = s.metrics.find((x) => x.id === id);
      return m && m.value !== null && m.status !== "not_measured" ? [{ id: s.id, date: s.date, metric: m }] : [];
    });
    const last = read.at(-1)?.metric;
    if (!last) return [];
    const points = read.filter((p) => p.metric.axis === last.axis).slice(-SHOWN);
    if (points.length < 2) return [];
    const u = usual?.established ? usual.metrics[id] : undefined;
    return [
      {
        id,
        name: last.name,
        points,
        range: last.range ? ([last.range.lo, last.range.hi] as const) : null,
        // A usual made from both camera positions describes neither.
        usual: u && Number.isFinite(u.sd) && read.length === points.length ? ([u.mean - u.sd, u.mean + u.sd] as const) : null,
        inRange: last.inRange,
      },
    ];
  });
}

/** The parts of a shot a trend needs: small enough to send with a page. */
export const trendShot = (id: string, date: string, metrics: readonly Metric[]): TrendShot => ({
  id,
  date,
  metrics: metrics.filter((m) => Object.values(FOLLOWED).some((ids) => ids.includes(m.id))),
});
