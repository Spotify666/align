// Makes the shots Aline shows as examples ("Try this", the sample reports): a real batter's own movement,
// the owner's, with only what a check asks for put right. Written to src/engine/fixtures/examples.json by
//   node scripts/motion/examples.mjs
//
// Until 2026-12-26 they were scripted by numbers, and it showed: knees that bent down the pitch, a chin in the
// air, shoulders wider than any batter's. Nobody moves like that. Now:
// - the front-foot defence is the owner's filmed one (public/motion/takes/real-ffd-side.json), the front foot down
//   a little sooner and a little further, everything still by the time the ball arrives, the bat straight;
// - the back-foot defence goes from the same stance to the positions traced from their back-foot clip
//   (src/lib/pose-starters.json), the feet put where the shot is coached;
// - the drive and the pull start from the same body, and are the only two authored: shown as "another shot".
// The arms and the bat of all of them are held by the one hold every figure is given (src/engine/hold.ts).

import { readFileSync } from "node:fs";
import type { Pose } from "@/engine/pose-model";
import { BAT, add, distance, mid, mul, sub, unit, type V3 } from "@/engine/rig";
import type { SemanticJoint } from "@/engine/scene";
import { fitTake, poseAt, JOINTS, type Fitted, type Lengths } from "@/lib/motion/fit";
import { TAKE_SCHEMA, type Shot, type Take } from "@/lib/motion/types";

const FPS = 60;
export const EXAMPLES_SCHEMA = "aline.examples/1";
type Key<T> = Array<readonly [t: number, v: T]>;
const root = new URL("../../", import.meta.url).pathname;
const read = (p: string) => JSON.parse(readFileSync(`${root}${p}`, "utf8"));

// ---------- Between keys

/** Eases into and out of every key and never goes past one (Fritsch and Butland), as a person's movement does. */
function through(keys: Key<number>, t: number): number {
  const n = keys.length;
  if (t <= keys[0]![0]) return keys[0]![1];
  if (t >= keys[n - 1]![0]) return keys[n - 1]![1];
  let i = 0;
  while (keys[i + 1]![0] < t) i++;
  const h = (k: number) => keys[k + 1]![0] - keys[k]![0];
  const d = (k: number) => (keys[k + 1]![1] - keys[k]![1]) / h(k);
  const m = (k: number) => {
    if (k <= 0 || k >= n - 1) return 0;
    const [a, b] = [d(k - 1), d(k)];
    if (a * b <= 0) return 0;
    const [u, v] = [2 * h(k) + h(k - 1), h(k) + 2 * h(k - 1)];
    return (u + v) / (u / a + v / b);
  };
  const s = (t - keys[i]![0]) / h(i);
  const [s2, s3] = [s * s, s ** 3];
  return (2 * s3 - 3 * s2 + 1) * keys[i]![1] + (s3 - 2 * s2 + s) * h(i) * m(i) + (3 * s2 - 2 * s3) * keys[i + 1]![1] + (s3 - s2) * h(i) * m(i + 1);
}
const throughV = (keys: Key<V3>, t: number): V3 => [0, 1, 2].map((k) => through(keys.map(([a, v]) => [a, v[k]!] as const), t)) as unknown as V3;

// ---------- The real batter

export const real: Fitted = fitTake(read("public/motion/takes/real-ffd-side.json") as Take, read("public/motion/shots/front_foot_defence.json") as Shot);
const L: Lengths = real.lengths;
const chest = (p: Pose) => mid(p.front_shoulder, p.back_shoulder);
const SIDES = ["front", "back"] as const;

export interface Example {
  shot: string;
  /** When the bat meets the ball, seconds from the start. */
  contact: number;
  poses: Pose[];
}

/** A movement given as every joint at each moment, solved on the one rig: bones one length, planted feet still, both hands on the bat. */
function solved(id: string, shot: string, n: number, contact: number, events: Record<string, number>, at: (t: number) => { joints: Record<SemanticJoint, V3>; bat: { handle: V3; dir: V3; face: V3 } }): Example {
  const times = Array.from({ length: n }, (_, i) => i / FPS);
  const seen = times.map(at);
  const take: Take = {
    schema: TAKE_SCHEMA, id, label: id, shot, battingSide: "right", provenance: { source: "traced", note: "" }, units: "body_height", statureM: 1.75, times, smoothed: true,
    points: { depth: "measured", joints: Object.fromEntries(JOINTS.map((j) => [j, seen.map((s) => [...s.joints[j], 1] as const)])) },
    batDir: { depth: "measured", dir: seen.map((s) => [...s.bat.dir, 1] as const), handle: seen.map((s) => [...s.bat.handle, 1] as const), face: seen.map((s) => [...s.bat.face, 1] as const) },
    events: { ...events, contact },
  } as unknown as Take;
  const file = read(`public/motion/shots/${shot}.json`) as Shot;
  const fit = fitTake(take, { ...file, impacts: [] });
  return { shot, contact, poses: fit.poses };
}

// ---------- The front-foot defence

/** Seconds of the owner's clip: standing, the bat's top, the foot down, the ball, and leaning right into it. */
const REAL = { still: 0.87, off: 1.33, top: 1.5349, down: 1.8352, ball: 1.9019, into: 2.02 };

export function frontFoot(o: { contact?: number; long?: number } = {}): Example {
  const ball = o.contact ?? 0.95;
  // The body in its own time, but there before the ball: the foot down a tenth of a second ahead, then still.
  const body: Key<number> = [[0, REAL.still], [ball - 0.57, REAL.off], [ball - 0.36, REAL.top], [ball - 0.115, REAL.down], [ball - 0.03, REAL.into - 0.02], [ball + 0.1, REAL.into], [3, REAL.into]];
  const hands: Key<number> = [[0, REAL.still], [ball - 0.57, REAL.off], [ball - 0.36, REAL.top], [ball - 0.1, 1.83], [ball, REAL.ball], [ball + 0.12, REAL.ball + 0.012], [3, REAL.ball + 0.012]];
  const further: Key<number> = [[0, 0], [ball - 0.5, 0], [ball - 0.115, 0.035], [3, 0.035]];
  const lean = (18 * Math.PI) / 180;
  return solved("front_foot_defence", "front_foot_defence", Math.round((o.long ?? 2) * FPS), ball, { backlift_top: ball - 0.36, foot_down: ball - 0.115 }, (t) => {
    const p = poseAt(real, through(body, t)).pose;
    const q = poseAt(real, through(hands, t)).pose;
    const step = through(further, t);
    const joints = Object.fromEntries(JOINTS.map((j) => [j, p[j]])) as Record<SemanticJoint, V3>;
    for (const j of ["front_knee", "front_ankle", "front_heel", "front_foot"] as const) joints[j] = add(joints[j], [step * (j === "front_knee" ? 0.7 : 1), 0, 0]);
    for (const j of ["front_hip", "back_hip", "front_shoulder", "back_shoulder", "head"] as const) joints[j] = add(joints[j], [step * 0.5, 0, 0]);
    // The hands where they were from the chest, which has gone on ahead of where it was.
    const by = sub(chest(joints as unknown as Pose), chest(q));
    for (const s of SIDES) for (const part of ["elbow", "wrist"] as const) joints[`${s}_${part}`] = add(q[`${s}_${part}`], by);
    const dir = unit(sub(q.bat_toe!, q.bat_handle!))!;
    // Straight by the time it meets the ball: how far a bat leans across is what one side-on camera shows least.
    const k = through([[0, 0], [ball - 0.2, 0], [ball - 0.02, 1], [3, 1]], t);
    const straight: V3 = [-Math.sin(lean), -Math.cos(lean), 0.06];
    const to = unit(add(mul(dir, 1 - k), mul(straight, k)))!;
    return { joints, bat: { handle: add(q.bat_handle!, by), dir: to, face: unit(add(mul(q.bat_face!, 1 - k), mul([1, -0.3, 0.1], k)))! } };
  });
}

export const LENGTHS = L;
void BAT; void distance; void throughV;
