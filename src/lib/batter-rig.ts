// Poses the batter's real body (public/art/batter, made by scripts/batter) from a shot's joints: which way
// each bone lies, for every surface that draws him. The joints given stay where they are; this only fills
// in what a set of points can't say and a body must: how the back curves from the hips to the
// shoulders, how a shoulder slides on the ribs, how a forearm turns between the elbow and the hand, how a
// fist closes on the handle, how the toes stay flat as a heel comes up, where the head looks.
//
// Drawing only: the analysis never reads this. Pure: the same pose always gives the same body
// (tests/batter-rig.test.ts). Units are body heights. The pose's axes are the shot's: forward, up, across
// to the off side; the body's own, standing at rest: left, up, the way it faces.

import type { Handle, Pose, V3 } from "@/engine/pose-model";
import { HAND_SIZE, handAt } from "@/engine/hold";
import { add, angleDeg, batFrame, cross, distance, dot, gripPoint, lerp, mid, mul, perpTo, rotate, sub, unit } from "@/engine/rig";

const SIDE = ["clavicle", "shoulder", "arm1", "arm2", "fore1", "fore2", "hand", "fist", "thigh1", "thigh2", "shin1", "shin2", "foot", "toe"] as const;
export const BONES = ["pelvis", "spine5", "spine4", "spine3", "spine2", "spine1", "neck1", "neck2", "head", ...(["L", "R"] as const).flatMap((s) => SIDE.map((b) => `${b}.${s}`)), "bat"];
const AT = Object.fromEntries(BONES.map((b, i) => [b, i])) as Record<string, number>;

/** Where the body's joints are when it stands at rest: left is +x, up +y, the way it faces +z. */
export type Rest = Record<string, V3>;

type M3 = readonly [V3, V3, V3]; // three rows
const X: V3 = [1, 0, 0];
const Y: V3 = [0, 1, 0];
const turned = (m: M3, p: V3): V3 => [dot(m[0], p), dot(m[1], p), dot(m[2], p)];
const flat = (x: V3, y: V3, z: V3): M3 => [[x[0], y[0], z[0]], [x[1], y[1], z[1]], [x[2], y[2], z[2]]];
const back = (m: M3): M3 => flat(m[0], m[1], m[2]);
const after = (a: M3, b: M3): M3 => {
  const c = back(b);
  return [turned(c, a[0]), turned(c, a[1]), turned(c, a[2])];
};
/** Three square directions: `a`, then as much of `b` as is square to it, then the one square to both. */
const frame = (a: V3, b: V3): M3 => {
  const x = unit(a) ?? X;
  const y = unit(perpTo(b, x)) ?? unit(perpTo(Math.abs(x[1]) < 0.9 ? Y : X, x))!;
  return flat(x, y, cross(x, y));
};
/** The turn that takes one frame to another. */
const from = (a: M3, b: M3): M3 => after(b, back(a));

type Q = readonly [number, number, number, number]; // x, y, z, w
function quat(m: M3): Q {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const t = a + e + i;
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    return [(h - f) / s, (c - g) / s, (d - b) / s, s / 4];
  }
  if (a > e && a > i) {
    const s = Math.sqrt(1 + a - e - i) * 2;
    return [s / 4, (b + d) / s, (c + g) / s, (h - f) / s];
  }
  if (e > i) {
    const s = Math.sqrt(1 + e - a - i) * 2;
    return [(b + d) / s, s / 4, (f + h) / s, (c - g) / s];
  }
  const s = Math.sqrt(1 + i - a - e) * 2;
  return [(c + g) / s, (f + h) / s, s / 4, (d - b) / s];
}
const matrix = ([x, y, z, w]: Q): M3 => [
  [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
];
/** Part of the way from one turn to another, the short way round. */
function between(a: M3, b: M3, t: number): M3 {
  const p = quat(a);
  let q = quat(b);
  let c = p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3];
  if (c < 0) [q, c] = [[-q[0], -q[1], -q[2], -q[3]], -c];
  const th = Math.acos(Math.min(1, c));
  const [u, v] = th < 1e-4 ? [1 - t, t] : [Math.sin((1 - t) * th) / Math.sin(th), Math.sin(t * th) / Math.sin(th)];
  const m = [0, 1, 2, 3].map((k) => u * p[k]! + v * q[k]!) as unknown as [number, number, number, number];
  const n = Math.hypot(...m) || 1;
  return matrix([m[0] / n, m[1] / n, m[2] / n, m[3] / n]);
}
/** How far `b` is turned from `a` round the direction `axis`, in radians, the short way. */
function twist(a: M3, b: M3, axis: V3): number {
  const q = quat(after(b, back(a)));
  const t = 2 * Math.atan2(q[0] * axis[0] + q[1] * axis[1] + q[2] * axis[2], q[3]);
  return t > Math.PI ? t - 2 * Math.PI : t < -Math.PI ? t + 2 * Math.PI : t;
}
const about = (axis: V3, rad: number): M3 => {
  const [x, y, z] = [rotate(X, axis, rad), rotate(Y, axis, rad), rotate([0, 0, 1], axis, rad)];
  return flat(x, y, z);
};
/** The shortest turn that takes direction `a` to `b`. */
function swing(a: V3, b: V3): M3 {
  const [u, w] = [unit(a) ?? Y, unit(b) ?? Y];
  const axis = unit(cross(u, w));
  return axis ? about(axis, Math.acos(Math.min(1, Math.max(-1, dot(u, w))))) : dot(u, w) > 0 ? flat(X, Y, [0, 0, 1]) : about(unit(perpTo(Math.abs(u[1]) < 0.9 ? Y : X, u))!, Math.PI);
}
const ease = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const RAD = Math.PI / 180;
/** How far the handle lies from square across the modelled hand: from the root of the first finger to the heel of the palm. */
const LIE = 18 * RAD;

/** The bones a joint of the editor moves, so that a picked joint shows the part of him it is. Front is a right-hander's left. */
export function bonesMovedBy(handle: Handle | null, flip: number): Set<string> {
  if (!handle) return new Set();
  if (handle === "head") return new Set(["head", "neck1", "neck2"]);
  if (handle === "chest") return new Set(["spine1", "spine2", "spine3", "clavicle.L", "clavicle.R", "shoulder.L", "shoulder.R"]);
  if (handle === "pelvis") return new Set(["pelvis", "spine5", "spine4", "thigh1.L", "thigh1.R"]);
  if (handle === "bat_toe") return new Set(["bat"]);
  const [role, part] = handle.split("_") as ["front" | "back", string];
  const side = (role === "front") === flip > 0 ? "L" : "R";
  const moved: Record<string, string[]> = {
    shoulder: ["shoulder", "arm1", "arm2"], elbow: ["arm2", "fore1"], wrist: ["fore2", "hand", "fist"], hip: ["thigh1"],
    knee: ["thigh2", "shin1", "shin2"], ankle: ["shin2", "foot"], heel: ["foot"], foot: ["foot", "toe"],
  };
  return new Set((moved[part] ?? []).map((b) => `${b}.${side}`));
}

/** Which way a head faces that isn't looking at anything known: down the pitch, and a little the way it is held out from the neck. */
const facing = (fromNape: V3): V3 => {
  const flatly = Math.hypot(fromNape[0], fromNape[2]) || 1;
  return unit([0.8 + (0.2 * fromNape[0]) / flatly, 0, (0.2 * fromNape[2]) / flatly])!;
};
/** The middle of the head: a pose has the nose. */
export const headMiddle = (p: Pose): V3 => add(sub(p.head, mul(facing(sub(p.head, mid(p.front_shoulder, p.back_shoulder))), 0.058)), [0, 0.022, 0]);

/** Where the batter is looking, when that is known (the ball); else worked out from how they stand. */
export interface Looks {
  at?: V3 | null;
}

/**
 * Where every bone lies: for each of BONES, twelve numbers (three rows of a turn and a place) that take a
 * point of the body at rest to where it is in the shot. `flip` is -1 for a left-hander, whose off side is
 * the other way: they are the same body turned round, never a mirrored one.
 */
export function poseBones(pose: Pose, rest: Rest, flip: 1 | -1 | number, looks: Looks = {}, out = new Float32Array(BONES.length * 12)): Float32Array {
  const w = (p: V3): V3 => [p[0], p[1], p[2] * flip];
  const L = flip > 0 ? "front" : "back";
  const role = (s: "L" | "R") => (s === "L" ? L : L === "front" ? "back" : "front");
  const j = (part: string, s: "L" | "R") => w(pose[`${role(s)}_${part}` as keyof Pose] as V3);
  const r = (name: string) => rest[name]!;

  /** `turn` about rest point `r0`, which goes to `p`; stretched by `k` along rest direction `along`. */
  const put = (bone: string, turn: M3, r0: V3, p: V3, along: V3 | null = null, k = 1) => {
    const o = AT[bone]! * 12;
    let m = turn;
    if (along && k !== 1) {
      const ta = turned(turn, along);
      m = turn.map((row, i) => add(row as V3, mul(along, (k - 1) * ta[i]!))) as unknown as M3;
    }
    const t = sub(p, turned(m, r0));
    for (let i = 0; i < 3; i++) {
      out[o + i * 4] = m[i]![0];
      out[o + i * 4 + 1] = m[i]![1];
      out[o + i * 4 + 2] = m[i]![2];
      out[o + i * 4 + 3] = t[i]!;
    }
  };
  /** Where a rest point has gone with a bone already placed. */
  const gone = (bone: string, p: V3): V3 => {
    const o = AT[bone]! * 12;
    return [0, 1, 2].map((i) => out[o + i * 4]! * p[0] + out[o + i * 4 + 1]! * p[1] + out[o + i * 4 + 2]! * p[2] + out[o + i * 4 + 3]!) as unknown as V3;
  };

  // ---------- The trunk: the hips and the ribs, each as its own points say, and a back that curves between them.
  const [hipL, hipR, shL, shR] = [j("hip", "L"), j("hip", "R"), j("shoulder", "L"), j("shoulder", "R")];
  const [hips, shoulders] = [mid(hipL, hipR), mid(shL, shR)];
  const [hips0, shoulders0] = [mid(r("thigh1.L"), r("thigh1.R")), mid(r("arm1.L"), r("arm1.R"))];
  const up = unit(sub(shoulders, hips)) ?? Y;
  const up0 = unit(sub(shoulders0, hips0))!;
  const lean = Math.acos(clamp(up[1], -1, 1));
  const over = unit(cross(up, Y)) ?? X;
  const bow = Math.min(0.34 * lean, 20 * RAD);
  const [upHips, upRibs] = [rotate(up, over, bow), rotate(up, over, -bow)];
  // A line of the shoulders not square to the back is mostly the shoulders sliding on the ribs, not the ribs tipping.
  const trunk0 = frame(up0, X);
  const placed = (across: V3, along: V3, bySide: number): M3 => {
    const byBack = from(trunk0, frame(along, across));
    const ac = unit(across) ?? X;
    const byLine = from(frame(X, up0), frame(ac, along));
    return between(byBack, byLine, bySide);
  };
  const pelvis = placed(sub(hipL, hipR), upHips, 0.6);
  const ribs = placed(sub(shL, shR), upRibs, 0.35);
  put("pelvis", pelvis, hips0, hips);
  put("spine1", ribs, shoulders0, shoulders);
  const [low0, high0] = [r("spine5"), r("spine1")];
  const [low, high] = [gone("pelvis", low0), gone("spine1", high0)];
  const reach = distance(low, high);
  const [t0, t1] = [mul(turned(pelvis, unit(sub(high0, low0))!), reach), mul(turned(ribs, unit(sub(high0, low0))!), reach)];
  const curve = (t: number): V3 => {
    const [a, b, c, d] = [2 * t ** 3 - 3 * t * t + 1, t ** 3 - 2 * t * t + t, -2 * t ** 3 + 3 * t * t, t ** 3 - t * t];
    return add(add(mul(low, a), mul(t0, b)), add(mul(high, c), mul(t1, d)));
  };
  const span0 = high0[1] - low0[1];
  const stretch = clamp(reach / distance(low0, high0), 0.8, 1.25);
  for (const b of ["spine5", "spine4", "spine3", "spine2"]) {
    const t = (r(b)[1] - low0[1]) / span0;
    put(b, between(pelvis, ribs, ease(-0.15, 1.05, t + 0.12)), r(b), curve(t), up0, stretch);
  }

  // ---------- The head: the nose is where it was seen; the eyes go to the ball, or down the pitch.
  const nose = w(pose.head);
  const nape = gone("spine1", r("neck1"));
  const toNose = sub(nose, nape);
  const ahead = facing(toNose);
  const target = looks.at ? w(looks.at) : null;
  const seen = target && target[0] > nose[0] - 0.1 && distance(target, nose) > 0.25 ? unit(sub(target, nose)) : null;
  const heading = seen ? (unit([seen[0] + 0.35 * ahead[0], 0, seen[2] + 0.35 * ahead[2]]) ?? ahead) : ahead;
  const level = unit(cross(Y, heading))!; // to their left
  const wanted = seen ? Math.asin(clamp(-seen[1], -0.3, 0.95)) * 0.8 : (8 + 34 * ease(0.86, 0.68, nose[1])) * RAD;
  const neck0 = distance(r("neck1"), r("head"));
  const face = (pitch: number): M3 => {
    const f = rotate(heading, level, pitch);
    const side = unit(add(level, mul(perpTo(turned(ribs, X), f), 0.12))) ?? level;
    return from(frame([0, 0, 1], X), frame(f, side));
  };
  // The head tips as far as the neck allows: neither pulled long nor pushed into the chest.
  let head = face(wanted);
  let least = Infinity;
  for (let d = -40; d <= 40; d += 4) {
    const h = face(wanted + d * RAD);
    const skull = sub(nose, turned(h, sub(r("nose"), r("head"))));
    const long = distance(skull, nape) / neck0;
    const bend = angleDeg(sub(skull, nape), turned(ribs, up0));
    const cost = (long < 0.9 ? 0.9 - long : long > 1.25 ? long - 1.25 : 0) * 6 + (d / 40) ** 2 * 0.5 + Math.max(0, bend - 45) / 30;
    if (cost < least) [least, head] = [cost, h];
  }
  put("head", head, r("nose"), nose);
  const skull = gone("head", r("head"));
  const neck = clamp(distance(skull, nape) / neck0, 0.75, 1.5);
  const line0 = unit(sub(r("head"), r("neck1")))!;
  const along = unit(sub(skull, nape)) ?? up;
  for (const [b, t] of [["neck1", 0.3], ["neck2", 0.7]] as const) {
    const base = between(ribs, head, t);
    const turn = after(swing(turned(base, line0), along), base);
    put(b, turn, r(b), lerp(nape, skull, distance(r(b), r("neck1")) / neck0), line0, neck);
  }

  // ---------- The bat: one rigid thing, its handle point where the two hands meet, its face where it looks.
  const bat = pose.bat_handle && pose.bat_toe ? { handle: w(pose.bat_handle), toe: w(pose.bat_toe) } : null;
  const batLine = bat ? (unit(sub(bat.toe, bat.handle)) ?? ([0, -1, 0] as V3)) : null;
  if (bat && batLine) {
    const face = batFrame(sub(pose.bat_toe!, pose.bat_handle!), pose.bat_face ?? null).face;
    put("bat", from(frame([0, -1, 0], [0, 0, 1]), frame(batLine, w(face))), [0, 0, 0], bat.handle);
  } else out.fill(0, AT.bat! * 12, AT.bat! * 12 + 12);

  for (const s of ["L", "R"] as const) {
    const n = (b: string) => `${b}.${s}`;
    // ---------- The arm.
    const [sh, el, wrist] = [j("shoulder", s), j("elbow", s), j("wrist", s)];
    const [sh0, el0, wr0] = [r(n("arm1")), r(n("fore1")), r(n("hand"))];
    const grip = bat && batLine ? gripPoint(bat.handle, batLine, role(s)) : null;
    const holding = grip && batLine && distance(grip, wrist) < HAND_SIZE * 2;
    // The fingers and palm are closed on the handle and turn with it; the wrist is where the arm has it, and between the
    // two the hand lies as that place says (src/engine/hold.ts), the same for either batting side by role.
    let hand: M3 | null = null;
    const wr = wrist;
    if (holding) {
      const h = handAt({ wrist: pose[`${role(s)}_wrist` as keyof Pose] as V3, grip: w(grip), dir: w(batLine), side: role(s) });
      const [g0, e0, p0] = [r(n("grip")), unit(sub(r(n("gripEnd")), r(n("grip"))))!, unit(sub(r(n("palm")), wr0))!];
      // How the hand lay when it was modelled closed on the handle (scripts/batter/people.py, LIE).
      const square0 = unit(perpTo(perpTo(sub(r(n("knuckles")), wr0), e0), p0))!;
      const along0 = add(mul(square0, Math.cos(LIE)), mul(e0, Math.sin(LIE)));
      hand = from(frame(along0, p0), frame(w(h.along), w(h.palm)));
      put(n("hand"), hand, wr0, wr);
      put(n("fist"), from(frame(e0, p0), frame(batLine, w(h.palm))), g0, grip);
    }
    const [upper0, lower0] = [sub(el0, sh0), sub(wr0, el0)];
    const [upper, lower] = [sub(el, sh), sub(wr, el)];
    const bend = angleDeg(upper, lower);
    const hinge0 = unit(cross(upper0, lower0))!;
    // Nearly straight, an elbow's bend can't be seen: the arm keeps the turn the shoulder gives it.
    const collar0 = r(n("clavicle"));
    const collar = gone("spine1", collar0);
    const slide = after(swing(turned(ribs, sub(sh0, collar0)), sub(sh, collar)), ribs);
    put(n("clavicle"), slide, collar0, collar, unit(sub(sh0, collar0)), clamp(distance(sh, collar) / distance(sh0, collar0), 0.7, 1.4));
    const loose = after(swing(turned(slide, upper0), upper), slide);
    const seenHinge = unit(cross(upper, lower));
    const k = ease(6, 24, bend);
    const hinge = seenHinge && k > 0 ? (unit(add(mul(seenHinge, k), mul(turned(loose, hinge0), 1 - k))) ?? seenHinge) : turned(loose, hinge0);
    const arm = from(frame(upper0, hinge0), frame(upper, hinge));
    const rolled = twist(loose, arm, unit(upper) ?? Y);
    const u0 = unit(upper0)!;
    const upperBy = distance(sh, el) / distance(sh0, el0);
    put(n("shoulder"), between(slide, loose, 0.5), sh0, sh);
    put(n("arm1"), after(about(unit(upper) ?? Y, rolled * 0.4), loose), sh0, sh, u0, upperBy);
    put(n("arm2"), after(about(unit(upper) ?? Y, rolled * 0.85), loose), sh0, sh, u0, upperBy);
    // The forearm turns along its length from the elbow to the hand, as the two bones in it cross.
    const elbow = from(frame(lower0, hinge0), frame(lower, hinge));
    const l = unit(lower) ?? Y;
    if (!hand) {
      hand = elbow;
      put(n("hand"), hand, wr0, wr);
      put(n("fist"), hand, wr0, wr);
    }
    const turn = twist(elbow, hand, l);
    const l0 = unit(lower0)!;
    const lowerBy = distance(el, wr) / distance(el0, wr0);
    put(n("fore1"), after(about(l, turn * 0.2), elbow), el0, el, l0, lowerBy);
    put(n("fore2"), after(about(l, turn * 0.65), elbow), el0, el, l0, lowerBy);

    // ---------- The leg and foot.
    const [hip, kn, an, heel, toe] = [j("hip", s), j("knee", s), j("ankle", s), j("heel", s), j("foot", s)];
    const [hip0, kn0, an0] = [r(n("thigh1")), r(n("shin1")), r(n("foot"))];
    const [heel0, toe0, ball0] = [r(n("heel")), r(n("toeTip")), r(n("toe"))];
    const [thigh0, shin0] = [sub(kn0, hip0), sub(an0, kn0)];
    const [thigh, shin] = [sub(kn, hip), sub(an, kn)];
    const footLine = unit(sub(toe, heel)) ?? X;
    const footLine0 = unit(sub(toe0, heel0))!;
    // The knee bends the way the foot points; once it is bent enough to see, the way it bends.
    const byFoot = unit(cross(footLine, unit(add(thigh, shin)) ?? [0, -1, 0])) ?? X;
    const seenKnee = unit(cross(thigh, shin));
    const kb = ease(8, 30, angleDeg(thigh, shin)) * (seenKnee && dot(seenKnee, byFoot) > -0.2 ? 1 : 0);
    const knee = seenKnee && kb > 0 ? (unit(add(mul(seenKnee, kb), mul(byFoot, 1 - kb))) ?? byFoot) : byFoot;
    const knee0 = unit(cross(footLine0, unit(add(thigh0, shin0))!))!;
    const hang = after(swing(turned(pelvis, thigh0), thigh), pelvis);
    const full = from(frame(thigh0, knee0), frame(thigh, knee));
    const td = unit(thigh) ?? Y;
    const roll = twist(hang, full, td);
    const th0 = unit(thigh0)!;
    const thighBy = distance(hip, kn) / distance(hip0, kn0);
    put(n("thigh1"), after(about(td, roll * 0.55), hang), hip0, hip, th0, thighBy);
    put(n("thigh2"), full, hip0, hip, th0, thighBy);
    const shinTurn = from(frame(shin0, knee0), frame(shin, knee));
    const sd = unit(shin) ?? Y;
    const s0 = unit(shin0)!;
    const shinBy = distance(kn, an) / distance(kn0, an0);
    // The sole goes where the heel and toe are; as a heel comes up the toes stay flat on the ground.
    const high = heel[1] - toe[1];
    const pitch = Math.atan2(high, Math.hypot(toe[0] - heel[0], toe[2] - heel[2]) || 1e-6);
    const flatWay = unit([footLine[0], 0, footLine[2]]) ?? X;
    const size = clamp(distance(heel, toe) / distance(heel0, toe0), 0.8, 1.25);
    const rising = pitch > 6 * RAD && toe[1] < 0.05;
    const toeTurn = from(frame(footLine0, Y), frame(rising ? flatWay : footLine, Y));
    const ball = rising ? sub(toe, turned(toeTurn, mul(sub(toe0, ball0), size))) : null;
    const footDir = ball ? (unit(sub(ball, heel)) ?? footLine) : footLine;
    // A foot goes over onto its edge with its ankle, so the shoe always meets the shin; no further than a foot goes.
    const lies0 = unit(sub(ball ? ball0 : toe0, heel0))!;
    const [over0, overNow] = [unit(perpTo(Y, lies0))!, unit(perpTo(Y, footDir)) ?? Y];
    const tipped = (up: V3, line: V3, by: V3) => Math.atan2(dot(cross(up, by), line), dot(up, by));
    const edge = clamp(tipped(overNow, footDir, perpTo(sub(an, heel), footDir)) - tipped(over0, lies0, perpTo(sub(an0, heel0), lies0)), -34 * RAD, 34 * RAD);
    const footTurn = from(frame(lies0, over0), frame(footDir, rotate(overNow, footDir, edge)));
    put(n("foot"), footTurn, heel0, heel, unit(sub(toe0, heel0)), size);
    put(n("toe"), rising ? toeTurn : footTurn, rising ? ball0 : heel0, rising ? gone(n("foot"), ball0) : heel, unit(sub(toe0, heel0)), size);
    const ankleTurn = twist(shinTurn, footTurn, sd);
    put(n("shin1"), shinTurn, kn0, kn, s0, shinBy);
    put(n("shin2"), after(about(sd, clamp(ankleTurn, -0.6, 0.6) * 0.4), shinTurn), kn0, kn, s0, shinBy);
  }
  return out;
}
