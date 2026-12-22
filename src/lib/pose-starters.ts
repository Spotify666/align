// Where a new shot model starts (/models): the real batter traced from the owner's own clips
// (scripts/trace/rig.py, public/art/model-*-side.json), at the moments Aline found in them: every
// joint, and the way the bat pointed. Not a generated pose (the owner, 2026-11-17: "the base
// model itself is wrong"). Read once into pose-starters.json:
//   node scripts/pose-starters.mjs > src/lib/pose-starters.json
// tests/traced-figure.test.ts fails whenever the traced figures would give other poses.

import { MODEL_JOINTS, MOMENTS, batDirection, chestOf, heldNaturally, pelvisOf, placeBat, segmentGap, type MomentId, type Pose, type V3 } from "@/engine/pose-model";
import { BAT, add, angleDeg, armStrain, cross, distance, dot, gripPoint, mul, restFace, sub, unit } from "@/engine/rig";
import { th } from "@/engine/registry";
import type { TargetShot } from "@/engine/types";
import type { TracedFigure, TracedMoment } from "./traced-figure";

type Xyz = [number, number, number];
const SIDES = ["front", "back"] as const;
export type Starters = Record<TargetShot, Record<MomentId, { joints: Record<string, Xyz>; bat: Xyz; hold?: { at: Xyz; face: Xyz; arms: Record<string, Xyz> } }>>;

/** What scripts/trace/hold.py works out from a clip (public/art/motion-ffd-hold.json): standing body heights, `scale` of them to one of the tracing's. */
export interface SolvedHold {
  scale: number;
  frames: Array<{ frame: number; joints: Record<string, number[]>; handle: number[]; dir: number[]; face: number[] }>;
}

const round = (n: number) => Math.round(n * 10000) / 10000;

/**
 * The starting poses from the traced figures: forward and up from the side-on clip, which sees
 * them; across from a clip of the same shot filmed from the bowler's end where there is one (the
 * back-foot defence), its arms worked out from the side-on clip itself (`armsFrom`). The front-foot defence has no such clip, so its across is worked out from its own
 * side clip (`holds`: scripts/trace/hold.py, the one hold that explains that clip): an estimate from
 * one camera, said so in the editor, and never another shot's footage (until 2026-11-18 it borrowed
 * the back-foot clip's, a different movement). And the bat's direction, hands to toe: in the side
 * plane, and across it where the hold says how far it leaned; with a hold, where the handle sat in the
 * hands and which way the face looked too.
 */
export function startersFrom(side: Record<TargetShot, TracedFigure>, front: Partial<Record<TargetShot, TracedFigure>> = {}, holds: Partial<Record<TargetShot, SolvedHold>> = {}): Starters {
  const out = {} as Starters;
  const arm = armOf(Object.values(holds)[0]); // the same batter in every clip: the owner
  for (const shot of ["front_foot_defence", "back_foot_defence"] as const) {
    out[shot] = {} as Starters[TargetShot];
    for (const m of MOMENTS) {
      const f = front[shot]?.moments[m.id];
      const t = seenElbows(side[shot].moments[m.id] ?? side[shot].moments.contact!, f, arm);
      const hold = holds[shot];
      const found = hold?.frames.find((x) => x.frame === t.frame);
      if (hold && !found) throw new Error(`the hold has no frame ${t.frame} (${m.id})`);
      const solved = found ? straighter(rescaled(found, hold!.scale)) : f && t.bat && arm ? armsFrom(t, f, arm) : null;
      const flat: Xyz = t.bat ? [t.bat.toe[0] - t.bat.handle[0], t.bat.toe[1] - t.bat.handle[1], 0] : [0, -1, 0];
      const tilt = solved ? solved.dir[2]! / Math.hypot(solved.dir[0]!, solved.dir[1]!) : 0;
      const bat: Xyz = [round(flat[0]), round(flat[1]), round(Math.hypot(flat[0], flat[1]) * tilt)];
      const across = (k: string) => (solved?.joints[k] ? round(solved.joints[k]![2]!) : f ? f.pose[k]![2] : t.pose[k]![2]);
      out[shot][m.id] = { joints: Object.fromEntries(MODEL_JOINTS.map((k) => [k, [t.pose[k]![0], t.pose[k]![1], across(k)] as Xyz])), bat, ...(solved ? { hold: held(solved, t.pose) } : {}) };
    }
  }
  return out;
}

type Solved = Omit<SolvedHold["frames"][number], "frame">;
const rescaled = (q: Solved, k: number): Solved => ({ ...q, joints: Object.fromEntries(Object.entries(q.joints).map(([j, p]) => [j, p.map((x) => x * k)])), handle: q.handle.map((x) => x * k) });
/** The batter's own upper arm and forearm, in the tracing's heights. */
const armOf = (h?: SolvedHold): { upper: number; fore: number } | null => {
  const j = h?.frames[0]?.joints;
  return j ? { upper: distance(j.front_shoulder as unknown as V3, j.front_elbow as unknown as V3) * h!.scale, fore: distance(j.front_elbow as unknown as V3, j.front_wrist as unknown as V3) * h!.scale } : null;
};

/** How far a model's bat leans across at the start, once it is down to the ball: a share of its length in the side view (about 20 degrees from the bowler's end). */
const LEAN = 0.3;

/**
 * The clip's hold with the bat brought nearer straight, once it is down to the ball. How far it leans
 * across is what one side-on camera shows least (a twentieth less length in the picture is twenty
 * degrees of lean: the solve read 44 at contact), and a model of a right shot starts from a straight
 * bat. As near straight as both arms can hold with the bat still where the side view shows it: the
 * hands move a few centimetres to suit, the least that keeps every wrist and forearm in its range.
 */
function straighter(q: Solved): Solved {
  const [x, y, z] = q.dir as [number, number, number];
  const flat = Math.hypot(x, y);
  if (y > -0.4 || z / flat <= LEAN) return q;
  const p = q.joints as unknown as Pose;
  let best: { cost: number; q: Pose } | null = null;
  for (const dz of [-0.12, -0.08, -0.04, 0, 0.04, 0.08]) for (const dx of [-0.04, -0.02, 0, 0.02]) for (const dy of [-0.03, 0, 0.03]) {
    const r = placeBat(p, [x / flat, y / flat, LEAN], add(q.handle as unknown as V3, [dx, dy, dz]), q.face as unknown as V3);
    const dir = batDirection(r)!;
    const cost = SIDES.reduce((c, s) => {
      const moved = (["elbow", "wrist"] as const).reduce((m, j) => m + (Math.hypot(r[`${s}_${j}`][0] - p[`${s}_${j}`][0], r[`${s}_${j}`][1] - p[`${s}_${j}`][1]) / 0.025) ** 2, 0);
      return c + moved + (armStrain({ shoulder: r[`${s}_shoulder`], elbow: r[`${s}_elbow`], wrist: r[`${s}_wrist`], grip: gripPoint(r.bat_handle!, dir, s), dir, side: s }) / 5) ** 2;
    }, heldNaturally(r) ? 0 : 100);
    if (!best || cost < best.cost) best = { cost, q: r };
  }
  const r = best!.q;
  return { joints: Object.fromEntries(MODEL_JOINTS.map((k) => [k, [...r[k]]])), handle: [...r.bat_handle!], dir: [...batDirection(r)!], face: [...r.bat_face!] };
}

/**
 * A side-on pose with an elbow the tracker lost put back. Behind the head, it reads the elbow at the
 * bat's handle, the forearm collapsed onto the hands (docs/11, "The front elbow": the engine doesn't
 * read such a frame either, by the same share). There the elbow goes where the bowler's-end clip of the
 * same shot shows it from its shoulder: in the back-foot contact, up above it, not under the chin.
 */
function seenElbows(t: TracedMoment, f: TracedMoment | undefined, arm: { upper: number; fore: number } | null): TracedMoment {
  if (!f || !arm) return t;
  const pose = { ...t.pose };
  for (const s of SIDES) {
    const [sh, e, w] = [t.pose[`${s}_shoulder`]!, t.pose[`${s}_elbow`]!, t.pose[`${s}_wrist`]!];
    if (Math.hypot(e[0] - w[0], e[1] - w[1]) >= th("bfd.elbow.min_forearm_share") * arm.fore) continue;
    const way = unit(sub(f.pose[`${s}_elbow`] as unknown as V3, f.pose[`${s}_shoulder`] as unknown as V3))!;
    pose[`${s}_elbow`] = [0, 1, 2].map((i) => round(sh[i]! + way[i]! * arm.upper)) as Xyz;
  }
  return { ...t, pose };
}

/**
 * The arms of a pose seen side-on, worked out across: the bowler's-end clip is another ball, so its
 * hands aren't where these were, and taking their across from it left arms as short as half their
 * length (the back-foot contact, until 2026-12-22). Instead: arms of the batter's own length, both hands
 * on the traced bat, neither wrist nor forearm past what an arm can do, as near the side-on tracing as
 * that allows and near the other clip's across where nothing else says. A search over where the hands
 * are and how far the bat leans across, from every way the elbows could point.
 */
function armsFrom(t: TracedMoment, f: TracedMoment, arm: { upper: number; fore: number }): Solved {
  const p0 = Object.fromEntries(MODEL_JOINTS.map((k) => [k, [t.pose[k]![0], t.pose[k]![1], f.pose[k]![2]] as V3])) as Pose;
  const bat = t.bat!;
  const [bx, by] = [bat.toe[0] - bat.handle[0], bat.toe[1] - bat.handle[1]];
  const reach = Math.hypot(bx, by);
  const flat = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const midZ = (p0.front_wrist[2] + p0.back_wrist[2]) / 2;
  type Try = { out: number[]; x: number[] };
  let best: { cost: number; q: Pose; at: Try } | null = null;
  const attempt = (at: Try) => {
    const [dx, dy, z, lean] = at.x as [number, number, number, number];
    const p: Pose = { ...p0 };
    SIDES.forEach((s, i) => {
      const [sh, e, w] = [p0[`${s}_shoulder`], p0[`${s}_elbow`], p0[`${s}_wrist`]];
      const k = Math.min(1, (arm.upper * 0.999) / flat(e, sh));
      const elbow: V3 = [sh[0] + (e[0] - sh[0]) * k, sh[1] + (e[1] - sh[1]) * k, sh[2] + at.out[i]! * Math.sqrt(Math.max(0, arm.upper ** 2 - (flat(e, sh) * k) ** 2))];
      p[`${s}_elbow`] = elbow;
      p[`${s}_wrist`] = add(elbow, mul(unit([w[0] - elbow[0], w[1] - elbow[1], z - elbow[2]])!, arm.fore));
    });
    const q = placeBat(p, [bx / reach, by / reach, lean], [bat.handle[0] + dx, bat.handle[1] + dy, z]);
    const dir = batDirection(q)!;
    // Which way the chest looks: an elbow goes little behind it.
    const chest = unit(cross(sub(q.front_shoulder, q.back_shoulder), sub(chestOf(q), pelvisOf(q))))!;
    const blade = [sub(q.bat_toe!, mul(dir, BAT.blade)), q.bat_toe!] as const;
    const clear = (a: V3, b: V3, by: number) => (Math.max(0, by - segmentGap(blade[0], blade[1], a, b)) / 0.02) ** 2;
    // The hands in front of the chest, the blade clear of the trunk, the shoulders and the head.
    const body = (Math.max(0, 0.14 - dot(sub(q.bat_handle!, chestOf(q)), chest)) / 0.03) ** 2
      + clear(chestOf(q), pelvisOf(q), 0.11) + clear(q.front_shoulder, q.back_shoulder, 0.08) + clear(q.head, chestOf(q), 0.09)
      + SIDES.reduce((x, s) => x + clear(q[`${s}_hip`], q[`${s}_knee`], 0.06) + clear(q[`${s}_knee`], q[`${s}_ankle`], 0.05), 0);
    // Hanging down to the ball, a defence's bat is upright from the bowler's end and shows its face.
    const down = Math.max(0, -dir[1]) ** 2;
    let cost = body + (lean / 0.5) ** 2 + down * ((lean / 0.2) ** 2 + (angleDeg(q.bat_face!, restFace(dir)) / 25) ** 2) + ((z - midZ) / 0.08) ** 2 + (flat(q.bat_handle!, [bat.handle[0], bat.handle[1], 0]) / 0.03) ** 2;
    for (const s of SIDES) {
      cost += (flat(q[`${s}_elbow`], p0[`${s}_elbow`]) / 0.03) ** 2 + (flat(q[`${s}_wrist`], p0[`${s}_wrist`]) / 0.03) ** 2;
      cost += (Math.max(0, -dot(sub(q[`${s}_elbow`], q[`${s}_shoulder`]), chest)) / 0.03) ** 2;
      cost += (armStrain({ shoulder: q[`${s}_shoulder`], elbow: q[`${s}_elbow`], wrist: q[`${s}_wrist`], grip: gripPoint(q.bat_handle!, dir, s), dir, side: s }) / 5) ** 2;
    }
    if (!best || cost < best.cost) best = { cost, q, at };
  };
  for (const out of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) for (const dz of [-0.1, 0, 0.1, 0.2]) for (const lean of [-0.5, 0, 0.5]) attempt({ out, x: [0, 0, midZ + dz, lean] });
  for (const step of [0.06, 0.03, 0.015])
    for (let turn = 0; turn < 3; turn++) {
      const from = best!.at;
      [step / 2, step / 2, step, step * 4].forEach((d, k) => [-d, d].forEach((v) => attempt({ out: from.out, x: from.x.map((y, i) => (i === k ? y + v : y)) })));
      if (best!.at === from) break;
    }
  const q = best!.q;
  const joints = Object.fromEntries(SIDES.flatMap((s) => (["elbow", "wrist"] as const).map((j) => [`${s}_${j}`, [...q[`${s}_${j}`]]])));
  return { joints, handle: [...q.bat_handle!], dir: [...batDirection(q)!], face: [...q.bat_face!] };
}

/** Where the bat sat in the hands (from the middle of the wrists), which way its face looked, and how far each elbow and wrist holding it is from where the tracing put it. */
function held(q: Solved, traced: Record<string, readonly number[]>): { at: Xyz; face: Xyz; arms: Record<string, Xyz> } {
  const [f, b] = [q.joints.front_wrist!, q.joints.back_wrist!];
  const arms = Object.fromEntries(SIDES.flatMap((s) => ([`${s}_elbow`, `${s}_wrist`] as const).map((j) => [j, [round(q.joints[j]![0]! - traced[j]![0]!), round(q.joints[j]![1]! - traced[j]![1]!), 0] as Xyz])));
  return { at: [0, 1, 2].map((i) => round(q.handle[i]! - (f[i]! + b[i]!) / 2)) as Xyz, face: q.face.map(round) as Xyz, arms };
}

export const asPose = (joints: Record<string, readonly [number, number, number]>): Pose => Object.fromEntries(MODEL_JOINTS.map((k) => [k, joints[k] as V3])) as Pose;
