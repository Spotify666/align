// A movement kept as poses at even times, whole numbers of a small unit, and read back as the smooth movement it was
// (scripts/motion/examples.mjs writes them). Nothing is worked out when one is played: a phone only reads.

import type { Pose } from "../pose-model";
import type { V3 } from "../rig";

export interface Kept {
  /** Seconds between poses, and what one of their whole numbers is worth (body heights). */
  every: number;
  unit: number;
  parts: string[];
  shots: Record<string, { from?: number; moments: Record<string, number>; poses: number[][] }>;
}

/** The pose at any time of a kept shot: a curve through the poses round it, still before the first and after the last. */
export function reader(kept: Kept, shot: string): (t: number) => Pose {
  const { poses, from = 0 } = kept.shots[shot]!;
  const last = poses.length - 1;
  const row = (i: number) => poses[Math.min(last, Math.max(0, i))]!;
  return (t) => {
    const x = Math.min(last, Math.max(0, (t - from) / kept.every));
    const i = Math.min(last - 1, Math.floor(x));
    const k = x - i;
    const [a, b, c, d] = [row(i - 1), row(i), row(i + 1), row(i + 2)];
    const at = (n: number) => (b[n]! + 0.5 * k * (c[n]! - a[n]! + k * (2 * a[n]! - 5 * b[n]! + 4 * c[n]! - d[n]! + k * (3 * (b[n]! - c[n]!) + d[n]! - a[n]!)))) * kept.unit;
    return Object.fromEntries(kept.parts.map((part, p): [string, V3] => [part, [at(p * 3), at(p * 3 + 1), at(p * 3 + 2)]])) as unknown as Pose;
  };
}
