// The shots Aline shows as examples (the sample reports, "Try this", the landing's own reading): a real batter's own
// movement, the owner's, with only what coaching or a check asks for put right (scripts/motion/examples.ts makes
// examples.json from it). Nothing here is scripted by numbers, so a knee, a chin or a hand never goes where nobody's
// does. DEMO DATA: an example, never shown as a recording, and read by no analysis.

import type { Pose } from "../pose-model";
import { GRIP, add, distance, mid, mul, rotate, sub, twoBone, unit, type V3 } from "../rig";
import data from "./examples.json";
import type { PlayedShot } from "./generate";
import { reader } from "./kept";

export type ExampleShot = keyof typeof data.shots;
/** What this batter does differently from the example. */
export interface Attempt {
  /** The upper body left behind, turned back about the hips: degrees. */
  back?: number;
  /** The head held back on the shoulders, chin up: degrees. */
  head?: number;
  /** The front foot further up the pitch than it should land (or shorter): metres. */
  foot?: number;
}

/** The batter the examples are drawn for (m), and how far in front of the stumps they stand (body heights). */
const TALL = 1.75;
const GUARD = 0.93;
/** From the top of the handle to the middle of the blade (m). */
const MIDDLE = 0.86 * 0.7;
/** The ball: a throw-down's pace for the front-foot shots, quicker and short for the back-foot one. */
const BALL = {
  front_foot_defence: { speed: 15, bounces: 3.6, exit: [1.2, -0.6, 0.3] },
  back_foot_defence: { speed: 28, bounces: null, exit: [1.2, -0.6, 0.3] },
  drive: { speed: 15, bounces: 3.6, exit: [14, 1.2, 1] },
} as const satisfies Record<ExampleShot, { speed: number; bounces: number | null; exit: readonly [number, number, number] }>;
const BOUNCE_SHORT = 8;

/** The example itself at a time: where every joint and the bat are, body heights from where the batter stands. */
export const exampleMovement = (shot: ExampleShot): ((t: number) => Pose) => reader(data, shot);
/** When the bat is highest, the stepping foot is down, and the bat meets the ball (seconds from the start). */
export const exampleMoments = (shot: ExampleShot) => data.shots[shot].moments;

const ease = (t: number, from: number, to: number) => {
  const k = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return k * k * (3 - 2 * k);
};
const UPPER = ["head", "front_shoulder", "back_shoulder", "front_elbow", "back_elbow", "front_wrist", "back_wrist", "bat_handle", "bat_toe"] as const;
const turnBack = (v: V3, deg: number) => rotate(v, [0, 0, 1], (deg * Math.PI) / 180);
/** Everything above the hips turned back about them, away from the bowler: one piece, so both hands keep their hold. */
function leftBehind(p: Pose, deg: number): Pose {
  if (!deg) return p;
  const hips = mid(p.front_hip, p.back_hip);
  const out = { ...p, bat_face: turnBack(p.bat_face!, deg) };
  for (const j of UPPER) out[j] = add(hips, turnBack(sub(p[j]!, hips), deg));
  return out;
}
/** The head turned back on the shoulders. */
function chinUp(p: Pose, deg: number): Pose {
  if (!deg) return p;
  const neck = mid(p.front_shoulder, p.back_shoulder);
  return { ...p, head: add(neck, turnBack(sub(p.head, neck), deg)) };
}
/** The front foot landed `far` further up the pitch (body heights): the body goes some of the way after it, and sinks until that leg has a bend in it. */
function footOut(p: Pose, far: number): Pose {
  if (!far) return p;
  const foot = (v: V3): V3 => [v[0] + far, v[1], v[2]];
  const ankles = { front: foot(p.front_ankle), back: p.back_ankle };
  const leg = (s: "front" | "back") => [distance(p[`${s}_hip`], p[`${s}_knee`]), distance(p[`${s}_knee`], p[`${s}_ankle`])] as const;
  let by: V3 = [far * GOES, 0, 0];
  for (let i = 0; i < 12; i++) {
    const hip = add(p.front_hip, by);
    const over = distance(hip, ankles.front) - LONG * (leg("front")[0] + leg("front")[1]);
    if (over <= 0) break;
    by = [by[0], by[1] - (over * distance(hip, ankles.front)) / (hip[1] - ankles.front[1]), by[2]];
  }
  const out: Pose = { ...p, front_ankle: ankles.front, front_heel: foot(p.front_heel), front_foot: foot(p.front_foot) };
  for (const j of ["front_hip", "back_hip", ...UPPER] as const) out[j] = add(p[j]!, by);
  for (const s of ["front", "back"] as const) out[`${s}_knee`] = twoBone(out[`${s}_hip`], leg(s)[0], leg(s)[1], ankles[s], sub(p[`${s}_knee`], mid(p[`${s}_hip`], p[`${s}_ankle`]))).mid;
  return out;
}
/** How much of the way the body goes after a foot, and how long a leg gets at most (a share of its two bones: a knee just off straight). */
const [GOES, LONG] = [0.35, 0.992];

/** An example shot, as it should be or with one thing to fix, and the ball that meets the middle of its bat. */
export function exampleShot(shot: ExampleShot, attempt: Attempt = {}): PlayedShot {
  const contact = contactOf(shot);
  const own = exampleMovement(shot);
  const played = (t: number): Pose => {
    const k = ease(t, contact - 0.5, contact - 0.16);
    const p = footOut(chinUp(leftBehind(own(t), (attempt.back ?? 0) * k), (attempt.head ?? 0) * k), ((attempt.foot ?? 0) / TALL) * k);
    return Object.fromEntries(Object.entries(p).map(([part, v]) => [part, part === "bat_face" ? v : add(v as V3, [GUARD, 0, 0])])) as unknown as Pose;
  };
  const p = played(contact);
  const dir = unit(sub(p.bat_toe!, p.bat_handle!))!;
  const [contactF, contactU, across] = mul(add(p.bat_handle!, mul(dir, MIDDLE / TALL - GRIP.top)), TALL);
  const { speed, bounces, exit } = BALL[shot];
  const bounceF = bounces === null ? BOUNCE_SHORT : contactF + bounces;
  // Bowled so that it arrives as the bat does (18.5 m from the stumps, a little slower off the pitch).
  const releaseT = contact - (18.5 - bounceF) / speed - (bounceF - contactF) / (speed * 0.88);
  return { played, ball: { releaseT, speed, bounceF, contactF, contactU, lateral: across * 2, exit: [...exit], visible: true } };
}
/** When the bat meets the ball in an example (seconds from its start). */
export const contactOf = (shot: ExampleShot): number => data.shots[shot].moments.contact;
