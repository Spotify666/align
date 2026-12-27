// Where a batter in a clip really stands. One camera sees everything flat: a foot nearer the lens looks lower than
// one further away, so from the bowler's end a front foot that has strode forward reads 20 cm under the ground and
// the back one floats over it; how far toward the lens the batter has moved isn't seen at all, so a foot standing still
// seems to slide as the body goes past it; and a camera that zooms or turns makes the whole body grow and climb.
// Standing people give all of it away: their feet are on the ground, a planted foot stays where it is, a foot is one
// solid piece, and a body keeps its size. This puts the seen points back where those say they were.
//
// Drawing only: the analysis never reads this. Pure. Units: body heights; axes: forward, up, across to the off side.

import type { Pose } from "@/engine/pose-model";
import { FOOT, add, distance, dot, len, mid, mul, sub, type V3 } from "@/engine/rig";
import { FEET, J, SIDES, footAnchors, footStates, joinFeet, smoothSeries, solidFeet, weightedMedian, type FootLengths, type Side, type Targets } from "./motion/feet";

/** The legs and the trunk together, as a share of a standing person (the engine's, engine/alignment.ts). */
const LEGS_AND_TRUNK = 0.779;
/** How high a phone is held to film a batter, as a share of the batter: what is at that height looks no higher or lower as it comes nearer. */
const LENS = 0.85;
/** How long a zoom or a turn of the camera is evened over (s, one standard deviation). */
const CAMERA_S = 0.08;
/** A foot is standing when its toe goes slower than this in the picture (body heights a second)… */
const STANDS_V = 0.16;
/** …for at least this long (s). */
const STANDS_S = 0.08;
/** Feet no further apart in height than this in a photo are both on the ground: one is only further from the lens. */
const NO_STEP = 0.1;

export interface Stood {
  poses: Array<Pose | null>;
  /** What each frame's points were multiplied by, to give the batter their own size. */
  sizes: number[];
  /** Where a thing that isn't part of the body (the ball) goes in a frame. */
  moved: (frame: number, p: V3) => V3;
}

/** `sight`: toward the camera, where depth is one camera's guess; null where it was seen. `follows`: the camera moved. */
export function stood(seen: ReadonlyArray<Pose | null>, times: number[], sight: V3 | null, follows: boolean): Stood {
  const poses = seen.map((p) => p && { ...p });
  const sizes = seen.map(() => 1);
  const shift = seen.map((): { low: number; deep: number } => ({ low: 0, deep: 0 }));
  for (let a = 0; a < seen.length; a++) {
    if (!seen[a]) continue;
    let b = a;
    while (seen[b + 1]) b++;
    const own = times.slice(a, b + 1);
    let ps = poses.slice(a, b + 1) as Pose[];
    if (sight) {
      sized(ps, own, follows).forEach((k, i) => (sizes[a + i] = k));
      ps = ps.map((p, i) => each(p, (v) => mul(v, sizes[a + i]!)));
      if (follows) {
        const { tilt, low } = fromAbove(ps, own, sight);
        ps = ps.map((p, i) => each(p, (v) => add(v, [0, tilt * dot(v, sight) - low[i]!, 0])));
        ps.forEach((_, i) => (shift[a + i] = { low: low[i]!, deep: 0 }));
      } else {
        const low = grounds(ps, own, sight);
        ps = ps.map((p, i) => level(p, low[i]!));
        const deep = towards(ps, own, sight);
        ps = ps.map((p, i) => each(p, (v) => add(v, mul(sight, deep[i]!))));
        ps.forEach((_, i) => (shift[a + i] = { low: (low[i]!.front + low[i]!.back) / 2, deep: deep[i]! }));
      }
    }
    ps = onFeet(ps, own, sight);
    // Nothing in the picture of a camera that moves stays still, but someone always has a foot on the ground.
    if (follows) ps = down(ps, evened(own, ps.map((p) => Math.min(...SIDES.flatMap((s) => [p[J(s, "heel")][1], p[J(s, "foot")][1]])))));
    ps.forEach((p, i) => (poses[a + i] = p));
    a = b;
  }
  return {
    poses, sizes,
    moved: (i, p) => {
      const q = mul(p, sizes[i]!);
      const { low, deep } = shift[i]!;
      return add(sub(q, [0, low * atHeight(q[1] - low), 0]), sight ? mul(sight, deep) : [0, 0, 0]);
    },
  };
}

const each = (p: Pose, f: (v: V3) => V3): Pose => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, f(v as V3)])) as unknown as Pose;
/** How much of its foot's drop in the picture a thing at this height shares: all of it on the ground, none at the lens's own height. */
const atHeight = (h: number) => Math.max(-0.3, Math.min(1, 1 - h / LENS));

/** What brings the legs and trunk in each frame to a standing person's: one size for the whole clip unless the camera moved. */
function sized(ps: Pose[], times: number[], follows: boolean): number[] {
  const long = ps.map((p) => {
    const legs = SIDES.map((s) => distance(p[J(s, "hip")], p[J(s, "knee")]) + distance(p[J(s, "knee")], p[J(s, "ankle")]));
    return Math.max(...legs) + distance(mid(p.front_hip, p.back_hip), mid(p.front_shoulder, p.back_shoulder));
  });
  if (!follows) return ps.map(() => LEGS_AND_TRUNK / (weightedMedian(long.map((x) => [x, 1])) || LEGS_AND_TRUNK));
  return smoothSeries(times, times.map(() => 0), long.map((x) => ({ v: [Math.log(LEGS_AND_TRUNK / x)], c: 1 })), CAMERA_S).map((x) => Math.exp(x?.v[0] ?? 0));
}

const down = (ps: Pose[], by: number[]) => ps.map((p, i) => each(p, (v) => sub(v, [0, by[i]!, 0])));
const evened = (times: number[], xs: number[]) => smoothSeries(times, times.map(() => 0), xs.map((x) => ({ v: [x], c: 1 })), CAMERA_S).map((x, i) => Math.min(x?.v[0] ?? 0, xs[i]!));

/**
 * A camera that follows a batter is a broadcast one, high up and far off: what is further away looks higher, by as much for
 * a head as for a foot. How much is read from the two feet, both mostly on the ground.
 */
function fromAbove(ps: Pose[], times: number[], sight: V3): { tilt: number; low: number[] } {
  const deep = (p: Pose, s: Side) => dot(p[J(s, "foot")], sight);
  const slopes = ps.flatMap((p): Array<[number, number]> => {
    const apart = deep(p, "front") - deep(p, "back");
    return Math.abs(apart) > 0.1 ? [[(soleOf(p, "back") - soleOf(p, "front")) / apart, 1]] : [];
  });
  const tilt = Math.max(0, Math.min(0.6, slopes.length ? weightedMedian(slopes) : 0));
  return { tilt, low: evened(times, ps.map((p) => Math.min(...SIDES.map((s) => soleOf(p, s) + tilt * deep(p, s))))) };
}

/** The lowest part of a foot's sole: a tracker marks a heel at the back of the shoe, not under it. */
const soleOf = (p: Pose, s: Side) => Math.min(p[J(s, "foot")][1], p[J(s, "heel")][1] - FOOT.heelMark * 0.13);

/** How high the ground under each foot looks in each frame: where the foot is when it stands, and in between while it steps. */
function grounds(ps: Pose[], times: number[], sight: V3): Array<Record<Side, number>> {
  const low = { front: ps.map((p) => soleOf(p, "front")), back: ps.map((p) => soleOf(p, "back")) };
  const lower = ps.map((_, i) => Math.min(low.front[i]!, low.back[i]!));
  const under = (s: Side): number[] => {
    const speed = ps.map((_, i) => {
      const [p, q] = [i, i].map((x, k) => {
        for (let f = x; ; f += k ? 1 : -1) if (f <= 0 || f >= ps.length - 1 || Math.abs(times[f]! - times[i]!) > 0.045) return Math.max(0, Math.min(ps.length - 1, f));
      }) as [number, number];
      const by = sub(ps[q]![J(s, "foot")], ps[p]![J(s, "foot")]);
      return q > p ? len(sub(by, mul(sight, dot(by, sight)))) / (times[q]! - times[p]!) : 0;
    });
    const stands: Array<{ from: number; to: number; at: number }> = [];
    for (let i = 0; i < ps.length; i++) {
      if (speed[i]! > STANDS_V) continue;
      let k = i;
      while (k + 1 < ps.length && speed[k + 1]! <= STANDS_V) k++;
      if (times[k]! - times[i]! >= STANDS_S) stands.push({ from: i, to: k, at: weightedMedian(low[s].slice(i, k + 1).map((v) => [v, 1])) });
      i = k;
    }
    if (!stands.length) {
      // A photo, or a foot that never stands still: on the ground if it is about as low as the other one.
      const [mine, lowest] = [weightedMedian(low[s].map((v) => [v, 1]), 0.1), weightedMedian(lower.map((v) => [v, 1]), 0.1)];
      return ps.map(() => (mine - lowest < NO_STEP ? mine : lowest));
    }
    return ps.map((_, i) => {
      const before = stands.findLast((x) => x.from <= i);
      const after = stands.find((x) => x.to >= i);
      if (!before || !after || before === after) return (before ?? after)!.at;
      const u = (times[i]! - times[before.to]!) / (times[after.from]! - times[before.to]!);
      return before.at + (after.at - before.at) * u;
    });
  };
  const at = { front: under("front"), back: under("back") };
  return ps.map((_, i) => ({ front: at.front[i]!, back: at.back[i]! }));
}

/** The body with the ground under each foot where it is: each leg by its own foot, the rest by the two together. */
function level(p: Pose, low: Record<Side, number>): Pose {
  const both = (low.front + low.back) / 2;
  return Object.fromEntries(
    Object.entries(p).map(([k, v]) => {
      const q = v as V3;
      const under = /_(knee|ankle|heel|foot)$/.test(k) ? low[k.startsWith("front") ? "front" : "back"] : both;
      return [k, sub(q, [0, under * atHeight(q[1] - under), 0])];
    }),
  ) as unknown as Pose;
}

/** How far the body has gone toward the camera by each frame: what keeps the foot it stands on where it is. */
function towards(ps: Pose[], times: number[], sight: V3): number[] {
  const flat = (p: Pose, s: Side) => sub(p[J(s, "foot")], mul(sight, dot(p[J(s, "foot")], sight)));
  const out = [0];
  for (let i = 1; i < ps.length; i++) {
    const dt = times[i]! - times[i - 1]!;
    const steps = SIDES.flatMap((s) => {
      const [p, q] = [ps[i - 1]!, ps[i]!];
      if (soleOf(q, s) > FEET.groundH || !(dt > 0) || distance(flat(p, s), flat(q, s)) / dt > STANDS_V) return [];
      return [dot(sub(p[J(s, "foot")], q[J(s, "foot")]), sight)];
    });
    out.push(out[i - 1]! + (steps.length ? steps.reduce((a, b) => a + b, 0) / steps.length : 0));
  }
  return out;
}

/** Each foot the one solid piece it is, a planted one on one spot, and none in the ground. */
function onFeet(ps: Pose[], times: number[], sight: V3 | null): Pose[] {
  const long = (s: Side) => weightedMedian(ps.map((p) => [distance(p[J(s, "heel")], p[J(s, "foot")]), 1]), sight ? 0.9 : 0.5);
  const [short, most] = FOOT.soles;
  const sole = sight ? { front: Math.max(long("front"), long("back")), back: Math.max(long("front"), long("back")) } : { front: long("front"), back: long("back") };
  for (const s of SIDES) sole[s] = Math.max(short, Math.min(most, sole[s]));
  const reach = (s: Side, along: number, up: number) => Math.hypot(along * sole[s], up * sole[s]);
  const L: FootLengths = {
    sole,
    heel: { front: reach("front", FOOT.ankle[0], FOOT.ankle[1]), back: reach("back", FOOT.ankle[0], FOOT.ankle[1]) },
    toe: { front: reach("front", 1 - FOOT.ankle[0], FOOT.ankle[1]), back: reach("back", 1 - FOOT.ankle[0], FOOT.ankle[1]) },
  };
  const PARTS = SIDES.flatMap((s) => (["ankle", "heel", "foot"] as const).map((part) => J(s, part)));
  const solid = solidFeet(times, ps.map((p) => Object.fromEntries(PARTS.map((j) => [j, { p: p[j], c: 1 }])) as unknown as Targets), L, sight);
  const states = footStates(times, solid, sight);
  const anchors = footAnchors(solid, states, L);
  const joined = joinFeet(times, solid, anchors);
  return ps.map((p, i) => {
    const q = { ...p };
    for (const s of SIDES) {
      const at = (part: string) => joined[i]![J(s, part)]!.p;
      const a = anchors[i]![s];
      const moves = [a.heel && sub(a.heel, at("heel")), a.toe && sub(a.toe, at("foot"))].filter((v): v is V3 => !!v);
      const by = moves.length ? mul(moves.reduce((x, y) => add(x, y)), 1 / moves.length) : ([0, 0, 0] as V3);
      const [ankle, heel, toe] = [add(at("ankle"), by), a.heel ?? add(at("heel"), by), a.toe ?? add(at("foot"), by)];
      // A foot just off the ground is mostly the tracker's noise: it settles onto it rather than hovers.
      const under = Math.min(heel[1], toe[1]);
      const settled = under <= 0 ? 0 : under < FEET.groundH ? (under * under) / FEET.groundH : under;
      const down: V3 = [0, settled - under, 0];
      q[J(s, "ankle")] = add(ankle, down);
      q[J(s, "heel")] = add(heel, down);
      q[J(s, "foot")] = add(toe, down);
    }
    return q;
  });
}
