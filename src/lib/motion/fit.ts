// Fitting one take of any batting shot to Aline's one rig (src/engine/rig.ts), and playing it back.
// The same skeleton, bat, camera model and constraints for every shot: a new shot is a take and a
// shot file (types.ts), never a change here.
//
// The pipeline:
//   1. Evidence: the joints in 3D with their confidences: triangulated from two or more calibrated
//      views (with each view's reprojection error), or one camera's 3D estimate (its depth labelled
//      an estimate), in body heights, by role (front / back).
//   2. One skeleton per take: each bone's length fitted once (a confidence-weighted median over the
//      take), then held fixed in every frame and every frame between.
//   3. Time: confidence-weighted local-linear smoothing on the real frame times, never across an
//      impact (bat on ball), so tracker noise goes and the action's own speed stays.
//   4. The feet: planted, pivoting on the toe, landing on the heel, sliding or lifted, read from the
//      smoothed heel and toe; a planted point is held where it stands, nothing goes below the ground.
//   5. Each frame solved hierarchically: the hips (moved, if needed, so the planted legs reach their
//      feet), the trunk, shoulders, head, legs, feet, and the arms with the bat as one rigid body,
//      both hands on its grip anchors while both hold it, one while one does, none after a release.
//      Elbows and knees keep their bend's side through straight positions (no flips).
//   6. Both hands on the bat through the whole movement, as a person's can be (src/engine/hold.ts).
// `poseAt` plays the fit at any time with the same solve, so a frame between two tracked ones keeps
// every length and the grip too. Read by no part of the analysis.

import { holdThrough, inHold, oneHand, seenIn, type Bones, type Hold, type Trust } from "@/engine/hold";
import { elbowPreference, type Pose } from "@/engine/pose-model";
import {
  BAT, FOOT, GRIP, add, carry, cross, dot, footAt, footOf, footWay, handleInHands, onSphere, onTwoSpheres, batFrame, distance, gripPoint, holds, len, mid, mul, perpTo, restFace, sub, twoBone, unit,
  type FootShape, type FootWay, type GripState, type V3,
} from "@/engine/rig";
import type { SemanticJoint } from "@/engine/scene";
import { reprojectionPx, triangulate } from "./camera";
import type { P3c, Shot, Take } from "./types";

export const JOINTS: readonly SemanticJoint[] = [
  "head", "front_shoulder", "back_shoulder", "front_elbow", "back_elbow", "front_wrist", "back_wrist",
  "front_hip", "back_hip", "front_knee", "back_knee", "front_ankle", "back_ankle", "front_heel", "back_heel", "front_foot", "back_foot",
];
const SIDES = ["front", "back"] as const;
type Side = (typeof SIDES)[number];
const J = (s: Side, part: string) => `${s}_${part}` as SemanticJoint;

/**
 * The fit's own settings, with where each comes from. A rig's, not the analysis's (never in the
 * registry). Chosen on the front- and back-foot defences and checked on shots held out of that
 * choice (tests/motion-fit.test.ts, docs/15).
 */
export const FIT = {
  /** Smoothing window (s, one standard deviation): a phone tracker jitters frame to frame (33 ms at 30 fps); a bat changes direction over about 0.1 s. */
  smoothS: 0.03,
  /** Below this confidence a sighting is a guess: it is kept only as a weak pull, and the joint is marked inferred. */
  seenConf: 0.3,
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
} as const;

export type FootState = "planted" | "pivot" | "heel" | "slide" | "lifted";
export interface Lengths {
  hipWidth: number;
  trunk: number;
  shoulderWidth: number;
  neck: number;
  upper: Record<Side, number>;
  fore: Record<Side, number>;
  thigh: Record<Side, number>;
  shin: Record<Side, number>;
  heel: Record<Side, number>;
  toe: Record<Side, number>;
  /** From the heel to the toe. */
  sole: Record<Side, number>;
}
export interface Normals {
  elbow: Record<Side, V3 | null>;
  knee: Record<Side, V3 | null>;
}
type Target = { p: V3; c: number } | null;
export type Targets = Record<SemanticJoint, Target>;
interface BatTarget {
  handle: V3 | null;
  dir: V3 | null;
  /** The way the hitting face looks, when the take knows it. */
  face: V3 | null;
}
interface Anchors {
  heel: V3 | null;
  toe: V3 | null;
}

export interface Fitted {
  take: Pick<Take, "id" | "label" | "shot" | "battingSide" | "provenance" | "events" | "statureM">;
  shot: Shot;
  times: number[];
  /** Which side of each impact a frame is on: nothing is smoothed or joined across one. */
  stretch: number[];
  poses: Pose[];
  lengths: Lengths;
  normals: Normals[];
  grip: GripState[];
  feet: Record<Side, FootState[]>;
  anchors: Array<Record<Side, Anchors>>;
  /** The evidence each frame was fitted to (after smoothing, in body heights). */
  targets: Targets[];
  /** Joints placed without a sighting (hidden, or below `FIT.seenConf`), per frame. */
  inferred: SemanticJoint[][];
  /** How the across (depth) axis is known. */
  depth: "triangulated" | "measured" | "estimated";
  /** The bat's across direction, and its roll (the face): seen, or the rig's estimate. */
  batDepth: "measured" | "unobserved";
  batRoll: "read" | "unobserved";
  /** How both hands hold the bat in each frame (src/engine/hold.ts); null where they don't both hold one. */
  holds: Array<Hold | null>;
  /** Per view: how far the fitted joints land from where that camera saw them (pixels). */
  reprojection: Array<{ camera: string; label: string; meanPx: number; maxPx: number; n: number }>;
}

// ---------- 1. Evidence ----------

export function evidence(take: Take): { raw: Targets[]; bat: BatTarget[]; depth: Fitted["depth"]; batDepth: Fitted["batDepth"] } {
  const k = take.units === "metre" ? 1 / take.statureM : 1;
  const n = take.times.length;
  const scale = (p: V3): V3 => mul(p, k);
  const raw: Targets[] = [];
  const bat: BatTarget[] = [];
  const views = take.views ?? [];
  for (let f = 0; f < n; f++) {
    const t = {} as Targets;
    for (const j of JOINTS) {
      if (views.length >= 2) {
        const s = views.flatMap((v) => {
          const q = v.joints[j]?.[f];
          return q ? [{ camera: v.camera, uv: [q[0], q[1]] as const, w: q[2] }] : [];
        });
        const p = triangulate(s);
        t[j] = p ? { p: scale(p), c: Math.min(...s.map((x) => x.w)) } : null;
      } else {
        const q: P3c = take.points?.joints[j]?.[f] ?? null;
        t[j] = q ? { p: scale([q[0], q[1], q[2]]), c: q[3] } : null;
      }
    }
    if (take.wristMark === "grip") for (const side of SIDES) {
      const w = t[J(side, "wrist")];
      const e = t[J(side, "elbow")];
      if (w && e) t[J(side, "wrist")] = { p: wristFromGrip(w.p, e.p), c: w.c };
    }
    raw.push(t);
    let handle: V3 | null = null;
    let dir: V3 | null = null;
    let face: V3 | null = null;
    const vb = views.filter((v) => v.bat);
    if (vb.length >= 2) {
      const tri = (key: "handle" | "toe") =>
        triangulate(vb.flatMap((v) => {
          const q = v.bat![key][f];
          return q ? [{ camera: v.camera, uv: [q[0], q[1]] as const, w: q[2] }] : [];
        }));
      const h = tri("handle");
      const to = tri("toe");
      if (h && to) {
        dir = unit(sub(to, h));
        // A tracked handle marks the top hand's grip (as a clip's bat is marked); the rig's handle
        // point is where the two gloves meet, `GRIP.top` further down.
        handle = add(scale(h), mul(dir ?? [0, -1, 0], GRIP.top));
      }
    }
    const d = take.batDir?.dir[f];
    if (!dir && d) {
      dir = unit([d[0], d[1], d[2]]);
      const h = take.batDir!.handle?.[f];
      const n = take.batDir!.face?.[f];
      if (h) handle = scale([h[0], h[1], h[2]]);
      if (n) face = unit([n[0], n[1], n[2]]);
    }
    bat.push({ handle, dir, face });
  }
  const depth = views.length >= 2 ? "triangulated" : take.points?.depth === "measured" ? "measured" : "estimated";
  const batDepth = (views.filter((v) => v.bat).length >= 2) || take.batDir?.depth === "measured" ? "measured" : "unobserved";
  return { raw, bat, depth, batDepth };
}

/** The wrist joint behind a mark at the grip: a hand's length back along the forearm. */
export function wristFromGrip(grip: V3, elbow: V3): V3 {
  return sub(grip, mul(unit(sub(grip, elbow)) ?? ([0, -1, 0] as V3), GRIP.hand));
}

/** Where the bat's handle is when only the arms were seen. */
const inHands = (t: Record<SemanticJoint, { p: V3 }>): V3 =>
  handleInHands({ front: { elbow: t.front_elbow.p, wrist: t.front_wrist.p }, back: { elbow: t.back_elbow.p, wrist: t.back_wrist.p } });

// ---------- 2. One skeleton ----------

/** The value with `share` of the weight at or below it (a half: the median). */
function weightedMedian(xs: Array<[number, number]>, share = 0.5): number {
  const s = xs.filter(([, w]) => w > 0).sort((a, b) => a[0] - b[0]);
  const total = s.reduce((a, [, w]) => a + w, 0);
  let acc = 0;
  for (const [x, w] of s) {
    acc += w;
    if (acc >= total * share) return x;
  }
  return s.length ? s[s.length - 1]![0] : 0;
}
function boneLength(raw: Targets[], f: (t: Targets) => [Target, Target] | null, share = 0.5): number {
  const xs: Array<[number, number]> = [];
  for (const t of raw) {
    const pair = f(t);
    if (!pair || !pair[0] || !pair[1]) continue;
    const w = Math.min(pair[0].c, pair[1].c);
    if (w >= FIT.seenConf) xs.push([distance(pair[0].p, pair[1].p), w]);
  }
  return weightedMedian(xs, share);
}
const midT = (a: Target, b: Target): Target => (a && b ? { p: mid(a.p, b.p), c: Math.min(a.c, b.c) } : null);

export function fitLengths(raw: Targets[], depth: Fitted["depth"] = "estimated"): Lengths {
  // From one camera whose depth is only estimated, the limb turned more along the camera's line
  // reads short: in the owner's side-on clip the far (back) arm read 6% shorter than the near one.
  // A short arm has to straighten to reach the bat while the other stays bent, so the arms couldn't
  // bend together as a batter's do (at contact 148° against 118°; the clip itself shows 123° and
  // 130°). A person's left and right limbs are one length, so there each pair takes the longer of
  // its two measures (foreshortening only ever shortens). For the same reason a limb there is as
  // long as it reads when seen longest (nine tenths of its readings are shorter), not as it reads in
  // the middle: the owner's back leg, straight in the stride, is 8% longer than its median reading,
  // and held to the median it pulled the hips down 6 cm to reach its own foot. Seen by two cameras,
  // each side is measured as it is and kept.
  const share = depth === "estimated" ? 0.9 : 0.5;
  const per = (a: string, b: string) => {
    const m = Object.fromEntries(SIDES.map((s) => [s, boneLength(raw, (t) => [t[J(s, a)], t[J(s, b)]], share)])) as Record<Side, number>;
    if (depth !== "estimated") return m;
    const v = Math.max(m.front, m.back);
    return { front: v, back: v };
  };
  // One camera sees a foot that points at it far too short: there a foot is as long as either looks at its longest, and
  // its ankle is where a person's is. Seen by two, it is measured.
  const flatSole = () => {
    const xs = raw.flatMap((t) => SIDES.flatMap((s): Array<[number, number]> => {
      const [a, b] = [t[J(s, "heel")], t[J(s, "foot")]];
      return a && b ? [[Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1] + FOOT.heelMark * FOOT.soles[0]), Math.min(a.c, b.c)]] : [];
    }));
    return Math.min(FOOT.soles[1], Math.max(FOOT.soles[0], weightedMedian(xs, 0.9)));
  };
  const one = depth === "estimated" ? footOf(flatSole()) : null;
  const both = (x: number) => ({ front: x, back: x });
  return {
    hipWidth: boneLength(raw, (t) => [t.front_hip, t.back_hip]),
    trunk: boneLength(raw, (t) => [midT(t.front_hip, t.back_hip), midT(t.front_shoulder, t.back_shoulder)]),
    shoulderWidth: boneLength(raw, (t) => [t.front_shoulder, t.back_shoulder]),
    neck: boneLength(raw, (t) => [midT(t.front_shoulder, t.back_shoulder), t.head]),
    upper: per("shoulder", "elbow"),
    fore: per("elbow", "wrist"),
    thigh: per("hip", "knee"),
    shin: per("knee", "ankle"),
    heel: one ? both(Math.hypot(...one.ankle)) : per("ankle", "heel"),
    toe: one ? both(Math.hypot(one.sole - one.ankle[0], one.ankle[1])) : per("ankle", "foot"),
    sole: one ? both(one.sole) : per("heel", "foot"),
  };
}

// ---------- 3. Time ----------

/** The take's frames split at its impacts: smoothing stays inside a stretch. */
function stretches(times: number[], impacts: number[]): number[] {
  return times.map((t) => impacts.filter((x) => t >= x).length);
}
/** Confidence-weighted local-linear smoothing on the real times, inside each stretch. */
function smoothSeries(times: number[], stretch: number[], values: Array<{ v: number[]; c: number } | null>, sigma: number): Array<{ v: number[]; c: number } | null> {
  const out: Array<{ v: number[]; c: number } | null> = [];
  const dims = values.find((x) => x)?.v.length ?? 3;
  for (let i = 0; i < times.length; i++) {
    let S0 = 0, S1 = 0, S2 = 0, cmax = 0;
    const T0 = new Array<number>(dims).fill(0);
    const T1 = new Array<number>(dims).fill(0);
    for (let j = 0; j < times.length; j++) {
      const x = values[j];
      if (!x || stretch[j] !== stretch[i]) continue;
      const dt = times[j]! - times[i]!;
      if (Math.abs(dt) > 3 * sigma) continue;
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
function smoothTargets(times: number[], stretch: number[], raw: Targets[]): Targets[] {
  const out: Targets[] = times.map(() => ({}) as Targets);
  for (const j of JOINTS) {
    const s = smoothSeries(times, stretch, raw.map((t) => (t[j] ? { v: [...t[j]!.p], c: t[j]!.c } : null)), FIT.smoothS);
    s.forEach((x, f) => (out[f]![j] = x ? { p: x.v as unknown as V3, c: x.c } : null));
  }
  return out;
}

// ---------- 4. The feet ----------

/** `flat`: the depth is one camera's guess, so a foot is still when it is still in the picture (its guessed depth wanders by a foot's length while it stands). */
function footStates(times: number[], t: Targets[], flat: boolean): Record<Side, FootState[]> {
  const out = {} as Record<Side, FootState[]>;
  for (const s of SIDES) {
    const speed = (j: SemanticJoint, f: number) => {
      const a = t[Math.max(0, f - 1)]![j];
      const b = t[Math.min(t.length - 1, f + 1)]![j];
      const dt = times[Math.min(t.length - 1, f + 1)]! - times[Math.max(0, f - 1)]!;
      return a && b && dt > 0 ? len([b.p[0] - a.p[0], b.p[1] - a.p[1], flat ? 0 : b.p[2] - a.p[2]]) / dt : Infinity;
    };
    const raw: FootState[] = t.map((x, f) => {
      const heel = x[J(s, "heel")];
      const toe = x[J(s, "foot")];
      const heelDown = !!heel && heel.p[1] < FIT.groundH;
      const toeDown = !!toe && toe.p[1] < FIT.groundH;
      const still = flat ? FIT.stillFlatV : FIT.stillV;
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
      if (i > 0 && times[k]! - times[i]! < FIT.minStateS) for (let m = i; m <= k; m++) st[m] = st[i - 1]!;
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
function solidFeet(times: number[], t: Targets[], L: Lengths, flat: boolean): Targets[] {
  const out = t.map((x) => ({ ...x }));
  for (const s of SIDES) {
    const along = (L.heel[s] ** 2 - L.toe[s] ** 2 + L.sole[s] ** 2) / (2 * (L.sole[s] || 1));
    const shape: FootShape = { sole: L.sole[s], ankle: [along, Math.sqrt(Math.max(0, L.heel[s] ** 2 - along * along))], heelMark: flat ? FOOT.heelMark * L.sole[s] : 0 };
    const parts = t.map((x) => {
      const [ankle, heel, toe] = [x[J(s, "ankle")], x[J(s, "heel")], x[J(s, "foot")]];
      return ankle && heel && toe ? { ankle: ankle.p, heel: heel.p, toe: toe.p } : null;
    });
    let last: FootWay | null = null;
    const ways = parts.map((x) => {
      if (!x) return null;
      last = footWay(x, shape, flat ? [0, 0, 1] : null, last);
      return { v: [...last.way, last.roll], c: 1 };
    });
    const even = flat ? smoothSeries(times, times.map(() => 0), ways, FIT.smoothS * 2) : ways;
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
function footAnchors(t: Targets[], feet: Record<Side, FootState[]>, L: Lengths): Array<Record<Side, Anchors>> {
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
 * (or arrives), the moving foot carries the difference and lets it go over `FIT.leaveS`, so neither
 * the foot nor the hips over it jump. Until 2026-12-22 they did, by up to 6 cm in one frame.
 */
function joinFeet(times: number[], t: Targets[], anchors: Array<Record<Side, Anchors>>): Targets[] {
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
        const u = from ? Math.abs(times[g]! - times[f]!) / FIT.leaveS : 1;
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

// ---------- 5. One frame ----------

/** Puts a foot point `length` from the ankle toward its target, never below the ground. */
function footPoint(ankle: V3, target: V3, length: number): V3 {
  let d = unit(sub(target, ankle)) ?? ([0, -1, 0] as V3);
  if (ankle[1] + d[1] * length < 0) {
    const y = -ankle[1] / length;
    const flat = unit([d[0], 0, d[2]]) ?? ([1, 0, 0] as V3);
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    d = [flat[0] * r, Math.max(-1, y), flat[2] * r];
  }
  return add(ankle, mul(d, length));
}

export interface FrameInput {
  targets: Targets;
  bat: BatTarget;
  grip: GripState;
  anchors: Record<Side, Anchors>;
  prev: Normals | null;
  /** A pose to fall back on for a joint with no sighting (the previous frame's). */
  fallback: Pose | null;
  /** The targets' depth is one camera's guess: a knee is placed where the picture shows it. */
  flat?: boolean;
}

/** How much a guessed depth counts beside the picture when a knee is placed (a pull, so it never hops from side to side). */
const GUESSED = 0.3;
/** What a radian between a bent knee and the way its toes point costs beside a body height out of place: 20 degrees is worth 2 cm. */
const OVER_TOES = 0.033;
/**
 * Which way a leg bends when its depth is a guess: of the places the knee can be (a circle round the
 * line from the hip to the ankle), the one that looks nearest to where the picture shows it, over the toes as a knee is.
 */
function kneeInPicture(hip: V3, thigh: number, shin: number, ankle: V3, seen: V3, toes: V3): V3 {
  const axis = unit(sub(ankle, hip)) ?? ([0, -1, 0] as V3);
  const d = Math.min(distance(hip, ankle), thigh + shin - 1e-6);
  const x = (thigh * thigh - shin * shin + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(thigh * thigh - x * x, 0));
  const centre = add(hip, mul(axis, x));
  const u = unit(perpTo([1, 0, 0], axis)) ?? ([0, 0, 1] as V3);
  const v = cross(axis, u);
  const ahead = unit(perpTo(toes, axis));
  const off = (a: number) => {
    const way = add(mul(u, Math.cos(a)), mul(v, Math.sin(a)));
    const q = sub(add(centre, mul(way, h)), seen);
    const turned = ahead ? Math.acos(Math.max(-1, Math.min(1, dot(way, ahead)))) : 0;
    return q[0] * q[0] + q[1] * q[1] + (GUESSED * q[2]) ** 2 + (OVER_TOES * turned) ** 2;
  };
  let best = 0;
  for (let i = 1; i < 36; i++) if (off((i * Math.PI) / 18) < off(best)) best = (i * Math.PI) / 18;
  for (let step = Math.PI / 36; step > 1e-4; step /= 2) for (const a of [best - step, best + step]) if (off(a) < off(best)) best = a;
  return add(mul(u, Math.cos(best)), mul(v, Math.sin(best)));
}

/** Solves one frame on the rig: every length held, the feet on their anchors, the hands on the bat. */
export function solveFrame(L: Lengths, x: FrameInput): { pose: Pose; normals: Normals; inferred: SemanticJoint[] } {
  const inferred: SemanticJoint[] = [];
  const T = (j: SemanticJoint): { p: V3; c: number } => {
    const t = x.targets[j];
    if (t && t.c >= FIT.seenConf) return t;
    inferred.push(j);
    if (t) return t;
    if (x.fallback) return { p: x.fallback[j], c: 0 };
    return { p: [0, 0.5, 0], c: 0 };
  };
  const t = Object.fromEntries(JOINTS.map((j) => [j, T(j)])) as Record<SemanticJoint, { p: V3; c: number }>;
  const p = {} as Record<SemanticJoint, V3>;

  // Where each foot's ankle must be: moved with its anchored points, as a rigid foot.
  const ankleGoal = {} as Record<Side, V3>;
  const heelGoal = {} as Record<Side, V3>;
  const toeGoal = {} as Record<Side, V3>;
  const anchored = {} as Record<Side, boolean>;
  for (const s of SIDES) {
    const a = x.anchors[s];
    const [ank, heel, toe] = [t[J(s, "ankle")].p, t[J(s, "heel")].p, t[J(s, "foot")].p];
    const shift = a.heel && a.toe ? sub(mid(a.heel, a.toe), mid(heel, toe)) : a.toe ? sub(a.toe, toe) : a.heel ? sub(a.heel, heel) : ([0, 0, 0] as V3);
    // The ankle hangs where its planted points stay exactly at the foot's own lengths from it.
    const near = add(ank, shift);
    ankleGoal[s] =
      a.heel && a.toe ? onTwoSpheres(a.heel, L.heel[s], a.toe, L.toe[s], near) : a.toe ? onSphere(a.toe, L.toe[s], near) : a.heel ? onSphere(a.heel, L.heel[s], near) : near;
    heelGoal[s] = a.heel ?? add(heel, shift);
    toeGoal[s] = a.toe ?? add(toe, shift);
    anchored[s] = !!(a.heel || a.toe);
  }

  // The hips, the trunk, the head. The hips move (if they must) so planted legs reach their feet.
  const hipMid = mid(t.front_hip.p, t.back_hip.p);
  const hipAxis = unit(sub(t.front_hip.p, t.back_hip.p)) ?? ([1, 0, 0] as V3);
  const trunkDir = unit(sub(mid(t.front_shoulder.p, t.back_shoulder.p), hipMid)) ?? ([0, 1, 0] as V3);
  let pelvis = hipMid;
  for (let i = 0; i < 8; i++) {
    let move: V3 = [0, 0, 0];
    let n = 0;
    for (const s of SIDES) {
      if (!anchored[s]) continue;
      const hip = add(pelvis, mul(hipAxis, (s === "front" ? 1 : -1) * L.hipWidth / 2));
      const need = distance(hip, ankleGoal[s]) - (L.thigh[s] + L.shin[s]) * 0.999;
      if (need > 0) {
        move = add(move, mul(unit(sub(ankleGoal[s], hip))!, need));
        n++;
      }
    }
    if (!n) break;
    pelvis = add(pelvis, mul(move, 1 / n));
  }
  p.front_hip = add(pelvis, mul(hipAxis, L.hipWidth / 2));
  p.back_hip = sub(pelvis, mul(hipAxis, L.hipWidth / 2));
  const chest = add(pelvis, mul(trunkDir, L.trunk));
  // The shoulders' line as seen (it need not be square to the spine: the shoulder girdle moves on the chest).
  const shAxis = unit(sub(t.front_shoulder.p, t.back_shoulder.p)) ?? hipAxis;
  p.front_shoulder = add(chest, mul(shAxis, L.shoulderWidth / 2));
  p.back_shoulder = sub(chest, mul(shAxis, L.shoulderWidth / 2));
  p.head = add(chest, mul(unit(sub(t.head.p, mid(t.front_shoulder.p, t.back_shoulder.p))) ?? trunkDir, L.neck));

  // The legs: the knee toward where it was seen, else the way the foot points; never flipping.
  const normals: Normals = { elbow: { front: null, back: null }, knee: { front: null, back: null } };
  for (const s of SIDES) {
    const hip = p[J(s, "hip")];
    const footDir = unit(sub(toeGoal[s], heelGoal[s])) ?? ([1, 0, 0] as V3);
    const seen = unit(sub(t[J(s, "knee")].p, hip));
    const w = Math.min(1, t[J(s, "knee")].c);
    const pole = x.flat && seen ? kneeInPicture(hip, L.thigh[s], L.shin[s], ankleGoal[s], t[J(s, "knee")].p, footDir) : add(mul(seen ?? footDir, w), mul(footDir, 1 - w));
    const r = twoBone(hip, L.thigh[s], L.shin[s], ankleGoal[s], pole, x.prev?.knee[s] ?? null);
    p[J(s, "knee")] = r.mid;
    p[J(s, "ankle")] = r.end;
    normals.knee[s] = r.normal;
    const moved = sub(r.end, ankleGoal[s]);
    p[J(s, "heel")] = footPoint(r.end, add(heelGoal[s], moved), L.heel[s]);
    p[J(s, "foot")] = footPoint(r.end, add(toeGoal[s], moved), L.toe[s]);
  }

  // The arms and the bat.
  const pose = p as Pose;
  const pref = elbowPreference({ ...pose, front_elbow: t.front_elbow.p, back_elbow: t.back_elbow.p, front_wrist: t.front_wrist.p, back_wrist: t.back_wrist.p } as Pose);
  const free = (s: Side) => {
    const sh = p[J(s, "shoulder")];
    const seen = unit(sub(t[J(s, "elbow")].p, sh));
    const w = Math.min(1, t[J(s, "elbow")].c);
    const pole = add(mul(seen ?? pref[s], w), mul(unit(pref[s])!, 1 - w));
    const r = twoBone(sh, L.upper[s], L.fore[s], t[J(s, "wrist")].p, pole, x.prev?.elbow[s] ?? null);
    p[J(s, "elbow")] = r.mid;
    p[J(s, "wrist")] = r.end;
    normals.elbow[s] = r.normal;
  };
  // Here the arms go where they were seen, and one hand alone where it holds; both hands on the bat are held together
  // through the whole movement (`fitTake`, `poseAt`).
  const d = x.bat.dir && unit(x.bat.dir);
  for (const s of SIDES) free(s);
  let out: Pose = { ...pose };
  if (d) {
    const face = batFrame(d, x.bat.face).face;
    const handle = x.bat.handle ?? (x.grip === "none" ? null : inHands(t));
    if (handle) {
      out = { ...pose, bat_handle: handle, bat_toe: add(handle, mul(d, BAT.handsToToe)), bat_face: face };
      const alone = SIDES.filter((s) => holds(x.grip, s));
      if (alone.length === 1) out = oneHand(out, alone[0]!, [L.upper[alone[0]!], L.fore[alone[0]!]]);
    }
  }
  return { pose: out, normals, inferred };
}

// ---------- The whole take ----------

const eventTime = (take: Pick<Take, "events" | "times">, id: string) =>
  id === "start" ? take.times[0]! : id === "end" ? take.times[take.times.length - 1]! : take.events[id];

/** How the hands hold the bat at time `t`, from the shot's grip events. */
export function gripAt(shot: Shot, take: Pick<Take, "events" | "times">, t: number): GripState {
  let state: GripState = shot.grip[0]?.state ?? "both";
  for (const g of shot.grip) {
    const at = eventTime(take, g.from);
    if (at !== undefined && t >= at - 1e-9) state = g.state;
  }
  return state;
}
/** The phase at time `t` (the last one begun), with its name and cue; null outside them. */
export function phaseAt(shot: Shot, take: Pick<Take, "events" | "times">, t: number) {
  let found: (typeof shot.phases)[number] | null = null;
  for (const ph of shot.phases) {
    const a = eventTime(take, ph.from);
    const b = eventTime(take, ph.to);
    if (a !== undefined && b !== undefined && t >= a - 1e-9 && t < b + (ph.to === "end" ? 1e-9 : 0)) found = ph;
  }
  return found;
}

/**
 * The bat's face through the take when it wasn't seen: toward the bowler as the bat meets the ball
 * (the first impact; with none, at rest), and from there carried along by the swing with no twist
 * of its own, so it never turns faster than the bat does.
 */
function carriedFaces(dirs: Array<V3 | null>, from: number): Array<V3 | null> {
  const out: Array<V3 | null> = dirs.map(() => null);
  const known = dirs.map((d, i) => (d ? i : -1)).filter((i) => i >= 0);
  if (!known.length) return out;
  const start = known.reduce((a, b) => (Math.abs(b - from) < Math.abs(a - from) ? b : a));
  const d0 = dirs[start]!;
  const toBowler = perpTo([1, 0, 0], d0);
  out[start] = len(toBowler) > 0.3 ? unit(toBowler) : restFace(d0);
  for (const step of [1, -1]) {
    let last = start;
    for (let i = start + step; i >= 0 && i < dirs.length; i += step) {
      if (!dirs[i]) continue;
      out[i] = unit(perpTo(carry(out[last]!, dirs[last]!, dirs[i]!), dirs[i]!));
      last = i;
    }
  }
  return out;
}

/** How sure a take is of the bat and the arms (src/engine/hold.ts): one camera guesses how near a hand is, two see it. */
const ONE_CAMERA: Trust = { sight: [0, 0, 1], deep: 5, handle: 1.5, lean: 2.5, face: 15, arms: 4 };
const ALL_ROUND: Trust = { sight: null, deep: 1, handle: 1.5, lean: 2.5, face: 15, arms: 4 };
const armsOf = (L: Lengths): Bones => ({ front: [L.upper.front, L.fore.front], back: [L.upper.back, L.fore.back] });

/** Fits a take of any shot. Throws only on a take that names another shot or lacks a shot's event. */
export function fitTake(take: Take, shot: Shot): Fitted {
  if (take.shot !== shot.shot) throw new Error(`take ${take.id} is a ${take.shot}, not a ${shot.shot}`);
  for (const e of shot.events) if (take.events[e.id] === undefined) throw new Error(`take ${take.id} has no time for ${e.id}`);
  const { raw, bat, depth, batDepth } = evidence(take);
  const times = take.times;
  const stretch = stretches(times, shot.impacts.map((id) => eventTime(take, id)!).filter((x) => x !== undefined));
  const L = fitLengths(raw, depth);
  const smooth = solidFeet(times, take.smoothed ? raw : smoothTargets(times, stretch, raw), L, depth === "estimated");
  const along = (key: keyof BatTarget): Array<V3 | null> =>
    take.smoothed ? bat.map((b) => b[key]) : smoothSeries(times, stretch, bat.map((b) => (b[key] ? { v: [...b[key]!], c: 1 } : null)), FIT.smoothS).map((x) => (x ? (x.v as unknown as V3) : null));
  const handles = along("handle");
  const dirs = along("dir").map((d) => (d ? unit(d) : null));
  const read = bat.some((b) => b.face);
  const impact = shot.impacts.map((id) => eventTime(take, id)!).filter((x) => x !== undefined)[0];
  const faces = read ? along("face") : carriedFaces(dirs, impact === undefined ? 0 : frameAt(times, impact).i);
  const flat = depth === "estimated";
  const feet = footStates(times, smooth, flat);
  const anchors = footAnchors(smooth, feet, L);
  const targets = joinFeet(times, smooth, anchors);
  const poses: Pose[] = [];
  const normals: Normals[] = [];
  const inferred: SemanticJoint[][] = [];
  const grip: GripState[] = [];
  for (let f = 0; f < times.length; f++) {
    const g = gripAt(shot, take, times[f]!);
    const r = solveFrame(L, {
      targets: targets[f]!,
      bat: { handle: handles[f]!, dir: dirs[f]!, face: faces[f]! },
      grip: g,
      anchors: anchors[f]!,
      prev: normals[f - 1] ?? null,
      fallback: poses[f - 1] ?? null,
      flat,
    });
    poses.push(r.pose);
    normals.push(r.normals);
    inferred.push(r.inferred);
    grip.push(g);
  }
  // Both hands on the bat, over each stretch they both hold it for.
  const bones = armsOf(L);
  const held: Array<Hold | null> = times.map(() => null);
  for (let f = 0; f < times.length; f++) {
    if (grip[f] !== "both" || !poses[f]!.bat_handle) continue;
    let end = f;
    while (end + 1 < times.length && grip[end + 1] === "both" && poses[end + 1]!.bat_handle) end++;
    const span = poses.slice(f, end + 1);
    const seen = span.map((p, k) => {
      const at = targets[f + k]!;
      const sure = (part: string) => ({ front: Math.min(1, at[J("front", part)]?.c ?? 0), back: Math.min(1, at[J("back", part)]?.c ?? 0) });
      const own = { ...p, ...Object.fromEntries(SIDES.flatMap((s) => ["elbow", "wrist"].flatMap((part) => (at[J(s, part)] ? [[J(s, part), at[J(s, part)]!.p]] : [])))) } as Pose;
      return { ...seenIn(read ? own : { ...own, bat_face: undefined }, bones)!, sure: { elbows: sure("elbow"), wrists: sure("wrist") } };
    });
    holdThrough(seen, times.slice(f, end + 1), flat ? ONE_CAMERA : ALL_ROUND).forEach((h, k) => {
      held[f + k] = h;
      poses[f + k] = inHold(span[k]!, h, bones);
    });
    f = end;
  }
  // How well the fit agrees with each camera.
  const reprojection = (take.views ?? []).map((v) => {
    const k = take.units === "metre" ? take.statureM : 1;
    const errs: number[] = [];
    poses.forEach((pose, f) => {
      for (const j of JOINTS) {
        const q = v.joints[j]?.[f];
        if (!q || q[2] < FIT.seenConf) continue;
        const e = reprojectionPx(v.camera, [q[0], q[1]], mul(pose[j], k));
        if (e !== null) errs.push(e);
      }
    });
    return { camera: v.camera.id, label: v.camera.label, meanPx: errs.reduce((a, b) => a + b, 0) / Math.max(1, errs.length), maxPx: Math.max(0, ...errs), n: errs.length };
  });
  return {
    take: { id: take.id, label: take.label, shot: take.shot, battingSide: take.battingSide, provenance: take.provenance, events: take.events, statureM: take.statureM },
    shot,
    times,
    stretch,
    poses,
    lengths: L,
    normals,
    grip,
    feet,
    anchors,
    targets,
    inferred,
    depth,
    batDepth,
    batRoll: read ? "read" : "unobserved",
    holds: held,
    reprojection,
  };
}

// ---------- Playing it back ----------

/** The frame index at or before `t`, and how far toward the next. */
export function frameAt(times: number[], t: number): { i: number; k: number } {
  const n = times.length;
  if (t <= times[0]!) return { i: 0, k: 0 };
  if (t >= times[n - 1]!) return { i: n - 1, k: 0 };
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (times[m]! <= t) lo = m;
    else hi = m;
  }
  return { i: lo, k: (t - times[lo]!) / (times[hi]! - times[lo]!) };
}

/**
 * A value between two fitted frames, along a smooth curve through the frames either side (a cubic
 * on the real frame times), never reaching across an impact. Straight lines between frames
 * (until 2026-12-22) held one speed for a frame and jumped to the next: the bat's turn changed by
 * over 100 degrees a second in one step, 30 times a second, which reads as a judder.
 */
function curve(times: number[], stretch: number[], i: number, k: number, at: (f: number) => V3 | null): V3 | null {
  const a = at(i);
  const b = at(i + 1);
  if (!a || !b) return a ?? b;
  const h = times[i + 1]! - times[i]!;
  const slope = (f: number): V3 => {
    const same = (g: number) => g >= 0 && g < times.length && stretch[g] === stretch[f] && at(g) !== null;
    const lo = same(f - 1) ? f - 1 : f;
    const hi = same(f + 1) ? f + 1 : f;
    return hi > lo ? mul(sub(at(hi)!, at(lo)!), 1 / (times[hi]! - times[lo]!)) : mul(sub(b, a), 1 / h);
  };
  const [k2, k3] = [k * k, k * k * k];
  return add(
    add(mul(a, 2 * k3 - 3 * k2 + 1), mul(b, 3 * k2 - 2 * k3)),
    add(mul(slope(i), h * (k3 - 2 * k2 + k)), mul(slope(i + 1), h * (k3 - k2))),
  );
}

/**
 * The fitted pose at any time, between frames too: the solved poses joined by a smooth curve
 * (`curve`) and solved again on the rig (every length, the grip and the planted feet held). The
 * same solve as the fit: what is played is what was fitted.
 */
export function poseAt(fit: Fitted, t: number): { pose: Pose; normals: Normals; grip: GripState; feet: Record<Side, FootState> } {
  const { i, k } = frameAt(fit.times, t);
  const a = fit.poses[i]!;
  const feet = { front: fit.feet.front[i]!, back: fit.feet.back[i]! };
  if (k < 1e-9 || i === fit.times.length - 1) return { pose: a, normals: fit.normals[i]!, grip: fit.grip[i]!, feet };
  const between = (at: (p: Pose) => V3 | undefined) => curve(fit.times, fit.stretch, i, k, (f) => at(fit.poses[f]!) ?? null);
  const targets = Object.fromEntries(JOINTS.map((j) => [j, { p: between((p) => p[j])!, c: 1 }])) as Targets;
  const dir = between((p) => (p.bat_handle && p.bat_toe ? sub(p.bat_toe, p.bat_handle) : undefined));
  const handle = between((p) => p.bat_handle);
  const face = between((p) => p.bat_face);
  // A foot planted in both frames keeps its anchor; otherwise it moves with the blend.
  const anchors = Object.fromEntries(
    SIDES.map((s) => {
      const A = fit.anchors[i]![s];
      const B = fit.anchors[i + 1]![s];
      const same = (x: V3 | null, y: V3 | null) => (x && y && distance(x, y) < 1e-9 ? x : null);
      return [s, { heel: same(A.heel, B.heel), toe: same(A.toe, B.toe) }];
    }),
  ) as Record<Side, Anchors>;
  const r = solveFrame(fit.lengths, { targets, bat: { handle, dir, face }, grip: fit.grip[i]!, anchors, prev: fit.normals[i]!, fallback: a });
  // The hands on the bat between two frames: the hold itself goes from one to the next, and the arms follow it.
  const [h0, h1] = [fit.holds[i], fit.holds[i + 1]];
  if (!h0 || !h1 || !handle || !dir || !face) return { pose: r.pose, normals: r.normals, grip: fit.grip[i]!, feet };
  const part = (at: (h: Hold) => V3) => curve(fit.times, fit.stretch, i, k, (f) => (fit.holds[f] ? at(fit.holds[f]!) : null))!;
  const [round, lie] = [part((h) => [h.round.front, h.round.back, 0]), part((h) => [h.lie.front, h.lie.back, 0])];
  const way = unit(dir)!;
  const hold: Hold = {
    handle, dir: way, face: batFrame(way, face).face, round: { front: round[0], back: round[1] }, lie: { front: lie[0], back: lie[1] },
    pole: { front: part((h) => h.pole.front), back: part((h) => h.pole.back) },
  };
  return { pose: inHold(r.pose, hold, armsOf(fit.lengths)), normals: r.normals, grip: fit.grip[i]!, feet };
}

/** The bat's frame for a pose (its face an estimate unless a take observed it). */
export const batFrameOf = (p: Pose) => (p.bat_handle && p.bat_toe ? batFrame(sub(p.bat_toe, p.bat_handle), p.bat_face ?? null) : null);
