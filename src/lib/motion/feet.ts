// A batter's feet through a movement, each the one solid piece it is, standing where it stands: which way it points,
// when it is planted, on its toes or in the air, the spot it is planted on, and an even step from one
// spot to the next. Shared by the fit of a filmed take (fit.ts) and the batter in a report (lib/batter-track.ts).
// Read by no part of the analysis.

import { FOOT, add, cross, distance, dot, footAt, footWay, len, mid, mul, perpTo, sub, unit, type FootShape, type FootWay, type V3 } from "@/engine/rig";
import type { SemanticJoint } from "@/engine/scene";

export const SIDES = ["front", "back"] as const;
export type Side = (typeof SIDES)[number];
export const J = (s: Side, part: string) => `${s}_${part}` as SemanticJoint;

/** Where a joint was seen, and how surely (0 to 1); null where it wasn't. */
export type Target = { p: V3; c: number } | null;
export type Targets = Record<SemanticJoint, Target>;

/** Where these come from: docs/15. Never the analysis's. */
export const FEET = {
  /** A foot point is on the ground below this height (body heights: about 5 cm on a 1.75 m batter, the tracker's noise at the feet). */
  groundH: 0.03,
  /** …and still below this speed (body heights per second: about 0.5 m/s, well under a stride's). */
  stillV: 0.3,
  /** One camera's take, its depth a guess: speed read in the picture only, where a dragged toe (the owner's back foot, 0.12 a second) is told from a planted one. */
  stillFlatV: 0.08,
  /** A foot leaves the spot it was planted on, and arrives at the next, over this long (s). */
  leaveS: 0.12,
  /** A contact state lasts at least this long (s), so one noisy frame never plants or lifts a foot. */
  minStateS: 0.06,
  /** How long a foot's way of pointing is evened over (s, one standard deviation). */
  evenS: 0.06,
} as const;

export type FootState = "planted" | "pivot" | "heel" | "slide" | "lifted";
/** Where a foot's planted points stay; null while they move. */
export interface Anchors {
  heel: V3 | null;
  toe: V3 | null;
}
/** One foot's lengths: from its ankle to its heel and to its toe, and from the heel to the toe. */
export interface FootLengths {
  heel: Record<Side, number>;
  toe: Record<Side, number>;
  sole: Record<Side, number>;
}

/** What each foot is doing. `sight`: the line of sight of the one camera there was, along which a depth is only its guess, so a foot is still when it is still in the picture (its guessed depth wanders by a foot's length while it stands); null when depth was seen. */
export function footStates(times: number[], t: Targets[], sight: V3 | null): Record<Side, FootState[]> {
  const out = {} as Record<Side, FootState[]>;
  for (const s of SIDES) {
    const speed = (j: SemanticJoint, f: number) => {
      const a = t[Math.max(0, f - 1)]![j];
      const b = t[Math.min(t.length - 1, f + 1)]![j];
      const dt = times[Math.min(t.length - 1, f + 1)]! - times[Math.max(0, f - 1)]!;
      if (!a || !b || dt <= 0) return Infinity;
      const by = sub(b.p, a.p);
      return len(sight ? sub(by, mul(sight, dot(by, sight))) : by) / dt;
    };
    const raw: FootState[] = t.map((x, f) => {
      const heel = x[J(s, "heel")];
      const toe = x[J(s, "foot")];
      const heelDown = !!heel && heel.p[1] < FEET.groundH;
      const toeDown = !!toe && toe.p[1] < FEET.groundH;
      const still = sight ? FEET.stillFlatV : FEET.stillV;
      const heelStill = heelDown && speed(J(s, "heel"), f) < still;
      const toeStill = toeDown && speed(J(s, "foot"), f) < still;
      if (heelStill && toeStill) return "planted";
      if (toeStill) return "pivot";
      if (heelStill) return "heel";
      if (heelDown && toeDown) return "slide";
      return "lifted";
    });
    // A state shorter than `minStateS` takes its neighbours' (the earlier one).
    const st = [...raw];
    let i = 0;
    while (i < st.length) {
      let k = i;
      while (k + 1 < st.length && st[k + 1] === st[i]) k++;
      if (i > 0 && times[k]! - times[i]! < FEET.minStateS) for (let m = i; m <= k; m++) st[m] = st[i - 1]!;
      i = k + 1;
    }
    out[s] = st;
  }
  return out;
}

/**
 * Each foot as the one solid piece it is (`footWay`): heel, toe and ankle always the same distances apart. The owner's back
 * foot, toes to the camera, read 13 cm long, and sank to its ankle when it was stood on the ground.
 */
export function solidFeet(times: number[], t: Targets[], L: FootLengths, sight: V3 | null): Targets[] {
  const out = t.map((x) => ({ ...x }));
  for (const s of SIDES) {
    const along = (L.heel[s] ** 2 - L.toe[s] ** 2 + L.sole[s] ** 2) / (2 * (L.sole[s] || 1));
    const shape: FootShape = { sole: L.sole[s], ankle: [along, Math.sqrt(Math.max(0, L.heel[s] ** 2 - along * along))], heelMark: sight ? FOOT.heelMark * L.sole[s] : 0 };
    const parts = t.map((x) => {
      const [ankle, heel, toe] = [x[J(s, "ankle")], x[J(s, "heel")], x[J(s, "foot")]];
      return ankle && heel && toe ? { ankle: ankle.p, heel: heel.p, toe: toe.p } : null;
    });
    let last: FootWay | null = null;
    const ways = parts.map((x) => {
      if (!x) return null;
      last = footWay(x, shape, sight, last);
      return { v: [...last.way, last.roll], c: 1 };
    });
    const even = sight ? smoothSeries(times, times.map(() => 0), ways, FEET.evenS) : ways;
    parts.forEach((x, f) => {
      const v = even[f]?.v;
      const way = v && unit([v[0]!, v[1]!, v[2]!]);
      if (!x || !way) return;
      const foot = footAt(x, shape, { way, roll: v[3]! });
      for (const [part, p] of [["ankle", foot.ankle], ["heel", foot.heel], ["foot", foot.toe]] as const) out[f]![J(s, part)] = { p, c: t[f]![J(s, part)]!.c };
    });
  }
  return out;
}

/**
 * Where each planted point stays: the confidence-weighted median of the stretch it is planted for, on the ground. A
 * foot further from a side-on camera than the other looks higher in its picture (4 cm on the owner's clip, the front
 * foot in the stance), so what is planted is put down on the ground, not left standing above it.
 */
export function footAnchors(t: Targets[], feet: Record<Side, FootState[]>, L: FootLengths): Array<Record<Side, Anchors>> {
  const out: Array<Record<Side, Anchors>> = t.map(() => ({ front: { heel: null, toe: null }, back: { heel: null, toe: null } }));
  for (const s of SIDES) {
    for (const [point, held] of [["heel", ["planted", "heel"]], ["foot", ["planted", "pivot"]]] as const) {
      const key = point === "foot" ? "toe" : "heel";
      let i = 0;
      while (i < t.length) {
        if (!(held as readonly string[]).includes(feet[s][i]!)) {
          i++;
          continue;
        }
        let k = i;
        while (k + 1 < t.length && (held as readonly string[]).includes(feet[s][k + 1]!)) k++;
        const xs = t.slice(i, k + 1).map((x) => x[J(s, point)]).filter((x): x is { p: V3; c: number } => !!x);
        if (xs.length) {
          const a: V3 = [0, 1, 2].map((d) => weightedMedian(xs.map((x) => [x.p[d]!, x.c]))) as unknown as V3;
          const anchor: V3 = [a[0], Math.max(0, a[1]), a[2]];
          for (let m = i; m <= k; m++) out[m]![s][key] = anchor;
        }
        i = k + 1;
      }
    }
    // Down on the ground, and its heel and toe as far apart as they are.
    for (const a of out.map((x) => x[s])) {
      if (a.heel && a.toe) {
        const [low, middle] = [Math.min(a.heel[1], a.toe[1]), mid(a.heel, a.toe)];
        const way = unit(sub(a.toe, a.heel)) ?? ([1, 0, 0] as V3);
        [a.heel, a.toe] = [-0.5, 0.5].map((k) => sub(add(middle, mul(way, k * L.sole[s])), [0, low, 0])) as [V3, V3];
        const sunk = Math.min(a.heel[1], a.toe[1]);
        [a.heel, a.toe] = [sub(a.heel, [0, sunk, 0]), sub(a.toe, [0, sunk, 0])];
      } else if (a.toe) a.toe = [a.toe[0], 0, a.toe[2]];
      else if (a.heel) a.heel = [a.heel[0], 0, a.heel[2]];
    }
  }
  return out;
}

/**
 * A planted foot stands on one spot while its sightings wander round it. Where it leaves that spot
 * (or arrives), the moving foot carries the difference and lets it go over `FEET.leaveS`, so neither
 * the foot nor the hips over it jump. Until 2026-12-22 they did, by up to 6 cm in one frame.
 */
export function joinFeet(times: number[], t: Targets[], anchors: Array<Record<Side, Anchors>>): Targets[] {
  const out = t.map((x) => ({ ...x }));
  for (const s of SIDES) {
    const gap = (f: number): V3 | null => {
      const a = anchors[f]![s];
      const pairs = ([["heel", "heel"], ["toe", "foot"]] as const).flatMap(([k, j]) => (a[k] && t[f]![J(s, j)] ? [sub(a[k]!, t[f]![J(s, j)]!.p)] : []));
      return pairs.length ? mul(pairs.reduce((p, q) => add(p, q), [0, 0, 0] as V3), 1 / pairs.length) : null;
    };
    const gaps = t.map((_, f) => gap(f));
    t.forEach((_, f) => {
      if (gaps[f]) return;
      let carry_: V3 = [0, 0, 0];
      for (const step of [-1, 1]) {
        let g = f + step;
        while (g >= 0 && g < t.length && !gaps[g]) g += step;
        const from = gaps[g];
        const u = from ? Math.abs(times[g]! - times[f]!) / FEET.leaveS : 1;
        if (from && u < 1) carry_ = add(carry_, mul(from, (1 + Math.cos(Math.PI * u)) / 2));
      }
      for (const part of ["ankle", "heel", "foot"]) {
        const j = J(s, part);
        const q = t[f]![j];
        if (q) out[f]![j] = { p: add(q.p, carry_), c: q.c };
      }
    });
  }
  return out;
}

// ---------- The knee over it ----------

/** How much a guessed depth counts beside the picture when a knee is placed (a pull, so it never hops from side to side). */
const GUESSED = 0.3;
/** What a radian between a bent knee and the way its toes point costs beside a body height out of place: 20 degrees is worth 2 cm. */
const OVER_TOES = 0.033;
/**
 * Which way a leg bends when its depth is a guess: of the places the knee can be (a circle round the
 * line from the hip to the ankle), the one that looks nearest to where the picture shows it, over the toes as a knee is.
 */
export function kneeInPicture(hip: V3, thigh: number, shin: number, ankle: V3, seen: V3, toes: V3, sight: V3): V3 {
  const axis = unit(sub(ankle, hip)) ?? ([0, -1, 0] as V3);
  const d = Math.min(distance(hip, ankle), thigh + shin - 1e-6);
  const x = (thigh * thigh - shin * shin + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(thigh * thigh - x * x, 0));
  const centre = add(hip, mul(axis, x));
  const u = unit(perpTo([1, 0, 0], axis)) ?? ([0, 0, 1] as V3);
  const v = cross(axis, u);
  // How far off a place on the circle is, worked out as numbers: its middle, and its two ways across.
  const from = sub(centre, seen);
  const [cc, cu, cv] = [dot(from, from), 2 * h * dot(from, u), 2 * h * dot(from, v)];
  const [sc, su, sv] = [dot(from, sight), h * dot(u, sight), h * dot(v, sight)];
  const ahead = perpTo(toes, axis);
  const toesAt = len(ahead) > 1e-9 ? Math.atan2(dot(ahead, v), dot(ahead, u)) : null;
  const off = (a: number) => {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const deep = sc + su * c + sv * s;
    const turned = toesAt === null ? 0 : Math.abs(Math.atan2(Math.sin(a - toesAt), Math.cos(a - toesAt)));
    return cc + h * h + cu * c + cv * s - deep * deep * (1 - GUESSED * GUESSED) + (OVER_TOES * turned) ** 2;
  };
  let best = 0;
  for (let i = 1; i < 36; i++) if (off((i * Math.PI) / 18) < off(best)) best = (i * Math.PI) / 18;
  for (let step = Math.PI / 36; step > 1e-4; step /= 2) for (const a of [best - step, best + step]) if (off(a) < off(best)) best = a;
  return add(mul(u, Math.cos(best)), mul(v, Math.sin(best)));
}

// ---------- Numbers over time ----------

/** The value with `share` of the weight at or below it (a half: the median). */
export function weightedMedian(xs: Array<[number, number]>, share = 0.5): number {
  const s = xs.filter(([, w]) => w > 0).sort((a, b) => a[0] - b[0]);
  const total = s.reduce((a, [, w]) => a + w, 0);
  let acc = 0;
  for (const [x, w] of s) {
    acc += w;
    if (acc >= total * share) return x;
  }
  return s.length ? s[s.length - 1]![0] : 0;
}
/** Confidence-weighted local-linear smoothing on the real times, inside each stretch. */
export function smoothSeries(times: number[], stretch: number[], values: Array<{ v: number[]; c: number } | null>, sigma: number): Array<{ v: number[]; c: number } | null> {
  const out: Array<{ v: number[]; c: number } | null> = [];
  const dims = values.find((x) => x)?.v.length ?? 3;
  for (let i = 0; i < times.length; i++) {
    let S0 = 0, S1 = 0, S2 = 0, cmax = 0;
    const T0 = new Array<number>(dims).fill(0);
    const T1 = new Array<number>(dims).fill(0);
    let from = i;
    while (from > 0 && times[i]! - times[from - 1]! <= 3 * sigma) from--;
    for (let j = from; j < times.length; j++) {
      const x = values[j];
      const dt = times[j]! - times[i]!;
      if (dt > 3 * sigma) break;
      if (!x || stretch[j] !== stretch[i]) continue;
      const w = x.c * Math.exp(-0.5 * (dt / sigma) ** 2);
      if (w <= 0) continue;
      S0 += w; S1 += w * dt; S2 += w * dt * dt;
      for (let d = 0; d < dims; d++) {
        T0[d]! += w * x.v[d]!;
        T1[d]! += w * dt * x.v[d]!;
      }
      if (Math.abs(dt) < sigma) cmax = Math.max(cmax, x.c);
    }
    if (S0 < 1e-6) {
      out.push(null);
      continue;
    }
    const det = S0 * S2 - S1 * S1;
    // Local line where the window is well spread; else the weighted mean.
    const v = T0.map((t0, d) => (det > 1e-9 * S0 * S0 ? (S2 * t0 - S1 * T1[d]!) / det : t0 / S0));
    out.push({ v, c: cmax || values[i]?.c || 0 });
  }
  return out;
}
