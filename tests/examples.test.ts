// The shots Aline shows as examples, held to a body. The owner, 2026-12-26: "Hands are distorted. They don't look
// aligned based on body movement and dynamics… Why do I have to keep reiterating the same things again and again."
// They were scripted by numbers, and no one had asked whether a person could stand so. Now they are a real batter's own
// movement (scripts/motion/examples.ts), and this asks it of every moment: both hands closed on the handle with no
// wrist or forearm past what one can do, bones that keep their length, elbows and knees that bend the way they bend,
// knees over their toes, feet on the ground, and the ball on the middle of the bat.
import { describe, expect, it } from "vitest";
import { exampleShot, type Attempt, type ExampleShot } from "@/engine/fixtures/examples";
import { bonesOf, poseStrain } from "@/engine/hold";
import type { Pose } from "@/engine/pose-model";
import { BAT, GRIP, angleDeg, distance, dot, mid, mul, add, sub, unit, type V3 } from "@/engine/rig";
import { SHOTS_IN_MOTION } from "@/lib/motion/all";

/** Closest distance between segments ab and cd. */
function segmentDistance(a: V3, b: V3, c: V3, d: V3): number {
  const u = sub(b, a);
  const v = sub(d, c);
  const w = sub(a, c);
  const A = dot(u, u), B = dot(u, v), C = dot(v, v), D = dot(u, w), E = dot(v, w);
  const den = A * C - B * B;
  let s = den > 1e-12 ? Math.min(1, Math.max(0, (B * E - C * D) / den)) : 0;
  let t = C > 1e-12 ? Math.min(1, Math.max(0, (B * s + E) / C)) : 0;
  s = A > 1e-12 ? Math.min(1, Math.max(0, (B * t - D) / A)) : 0;
  t = C > 1e-12 ? Math.min(1, Math.max(0, (B * s + E) / C)) : 0;
  const p = [a[0] + u[0] * s, a[1] + u[1] * s, a[2] + u[2] * s] as const;
  const q = [c[0] + v[0] * t, c[1] + v[1] * t, c[2] + v[2] * t] as const;
  return distance(p, q);
}

const CM = 175; // the batter the examples are drawn for
const SHOTS: Array<[string, ExampleShot, Attempt]> = [
  ["front-foot defence", "front_foot_defence", {}],
  ["front-foot defence, the head left behind", "front_foot_defence", { back: 12, head: 24 }],
  ["back-foot defence", "back_foot_defence", {}],
  ["back-foot defence, the front foot left out", "back_foot_defence", { foot: 0.2 }],
  ["drive", "drive", {}],
];
const PLAYED: Array<[string, (t: number) => Pose, number, number]> = [
  ...SHOTS.map(([name, shot, attempt]) => [name, exampleShot(shot, attempt).played, 0, 1.9] as [string, (t: number) => Pose, number, number]),
  ...SHOTS_IN_MOTION.filter((s) => s.filmed).map((s) => [s.name, s.poseAt, s.from, s.to] as [string, (t: number) => Pose, number, number]),
];
const SIDES = ["front", "back"] as const;
const bend = (a: V3, b: V3, c: V3) => angleDeg(sub(b, a), sub(c, b));

describe.each(PLAYED)("%s", (_, at, from, to) => {
  const times = Array.from({ length: Math.round((to - from) * 120) + 1 }, (_, i) => from + i / 120);
  const poses = times.map(at);

  it("is held as a person can hold it, by both hands, all the way through", () => {
    // Within the reading back of the kept movement: half a centimetre at the hand is a few degrees at the wrist.
    for (const [i, p] of poses.entries()) {
      const past = poseStrain(p)!;
      expect(Math.max(past.front, past.back), `at ${times[i]!.toFixed(2)} s`).toBeLessThan(9);
    }
    const mean = poses.reduce((n, p) => n + Math.max(...Object.values(poseStrain(p)!)), 0) / poses.length;
    expect(mean).toBeLessThan(3);
  });

  it("is one body: every bone and the bat keep their length", () => {
    const [first] = poses as [Pose];
    const bones: Array<(p: Pose) => number> = [
      ...SIDES.flatMap((s) => [(p: Pose) => bonesOf(p)[s][0], (p: Pose) => bonesOf(p)[s][1], (p: Pose) => distance(p[`${s}_hip`], p[`${s}_knee`]), (p: Pose) => distance(p[`${s}_knee`], p[`${s}_ankle`]), (p: Pose) => distance(p[`${s}_heel`], p[`${s}_foot`])]),
      (p) => distance(mid(p.front_hip, p.back_hip), mid(p.front_shoulder, p.back_shoulder)),
      (p) => distance(p.front_shoulder, p.back_shoulder),
      (p) => distance(p.bat_handle!, p.bat_toe!),
    ];
    for (const p of poses) for (const [k, f] of bones.entries()) expect(Math.abs(f(p) - f(first)) * CM, `bone ${k}`).toBeLessThan(1.2);
  });

  it("bends every elbow and knee, none locked and none folded shut", () => {
    // An elbow folds to about 150 degrees (AAOS), 0 being straight.
    for (const p of poses) for (const s of SIDES) {
      const elbow = bend(p[`${s}_shoulder`], p[`${s}_elbow`], p[`${s}_wrist`]);
      expect(elbow).toBeGreaterThan(14);
      expect(elbow).toBeLessThan(146);
      const knee = bend(p[`${s}_hip`], p[`${s}_knee`], p[`${s}_ankle`]);
      expect(knee).toBeGreaterThan(4);
      expect(knee).toBeLessThan(110);
    }
  });

  it("stands on the ground, and a foot that is down stays where it is", () => {
    for (const [i, p] of poses.entries()) for (const s of SIDES) {
      const low = Math.min(p[`${s}_heel`][1], p[`${s}_foot`][1]) * CM;
      expect(low, `${s} at ${times[i]!.toFixed(2)} s`).toBeGreaterThan(-1);
      const next = poses[i + 1];
      if (next && Math.max(p[`${s}_heel`][1], p[`${s}_foot`][1], next[`${s}_heel`][1], next[`${s}_foot`][1]) * CM < 0.3) expect(distance(p[`${s}_ankle`], next[`${s}_ankle`]) * CM).toBeLessThan(0.6);
    }
  });

  it("moves without a jump anywhere", () => {
    for (let i = 1; i < poses.length; i++) for (const [part, v] of Object.entries(poses[i]!)) {
      if (part === "bat_face") continue;
      // A bat's toe coming down at under 70 km/h is the quickest thing in any of them; of the body, the drive's back elbow on the way down.
      expect(distance(v as V3, poses[i - 1]![part as keyof Pose] as V3) * CM * 120, part).toBeLessThan(part === "bat_toe" ? 1900 : 950);
    }
  });
});

describe.each(SHOTS)("%s, and the ball", (_, shot, attempt) => {
  const { played, ball } = exampleShot(shot, attempt);
  it("meets the middle of the blade, clear of the front pad", () => {
    const contact = ball.releaseT + (18.5 - ball.bounceF) / ball.speed + (ball.bounceF - ball.contactF) / (ball.speed * 0.88);
    const p = played(contact);
    const dir = unit(sub(p.bat_toe!, p.bat_handle!))!;
    const met: V3 = [ball.contactF / 1.75, ball.contactU / 1.75, ball.lateral / 2 / 1.75];
    const along = dot(sub(met, p.bat_handle!), dir);
    expect(distance(met, add(p.bat_handle!, mul(dir, along))) * CM).toBeLessThan(0.5);
    // Between the shoulders of the blade and its toe, nearer the toe than the hands.
    expect(along).toBeGreaterThan(BAT.handsToToe - BAT.blade + 0.05);
    expect(along).toBeLessThan(BAT.handsToToe - 0.03);
    expect(GRIP.top + along).toBeCloseTo((0.86 * 0.7) / 1.75, 6);
    // In front of the body, and the ball not in the ground.
    expect(ball.contactU).toBeGreaterThan(0.1);
    const blade: V3 = add(p.bat_toe!, mul(dir, -BAT.blade));
    expect(segmentDistance(blade, p.bat_toe!, p.front_knee, p.front_ankle) * CM).toBeGreaterThan(7);
  });
});
