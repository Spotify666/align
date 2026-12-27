import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { poseStrain } from "@/engine/hold";
import type { Pose } from "@/engine/pose-model";
import { angleDeg, distance, dot, handleInHands, restFace, sub, unit, type V3 } from "@/engine/rig";
import { fitTake, poseAt } from "@/lib/motion/fit";
import type { Shot, Take } from "@/lib/motion/types";
import { SHOTS_IN_MOTION } from "@/lib/motion/all";
import { FILMED, HOME_VIEW } from "@/lib/motion/moving";
import { toScreen } from "@/lib/motion/view";

// How the bat is held (2026-12-22, the owner: "the motion… near the hands, wrist, along with bat
// dynamics still seem off", then "the forearm angle twist still doesn't align… check the right
// forearm"). Each fault that was found has its own check here.

const json = (p: string) => JSON.parse(readFileSync(p, "utf8"));

describe("the bat's face when nothing says which way it looks", () => {
  it("turns smoothly through a whole defence: never over in one step as the bat passes level", () => {
    let prev: V3 | null = null;
    // From the top of the backlift, back and down past level, to the ball.
    for (let a = 100; a <= 285; a += 1) {
      const r = (a * Math.PI) / 180;
      const d = unit([Math.cos(r), Math.sin(r), 0.15])!;
      const f = restFace(d);
      expect(Math.abs(dot(f, d))).toBeLessThan(1e-9);
      if (prev) expect(angleDeg(prev, f), `${a}`).toBeLessThan(3);
      prev = f;
    }
    expect(restFace([0, -1, 0])[0]).toBeGreaterThan(0.99); // the blade down: toward the bowler
  });
  it("a bat put in two hands is in the hands, a hand's length on from the wrists", () => {
    const at = handleInHands({ front: { elbow: [0, 0.2, 0], wrist: [0, 0.05, 0] }, back: { elbow: [-0.15, 0, 0], wrist: [0, 0, 0] } });
    expect(distance(at, [0.025, 0, 0])).toBeLessThan(1e-9);
  });
});

describe("the home page's batter holds the bat as the clip shows", () => {
  const take = json("scripts/motion/filmed/take.json") as Take;
  const fit = fitTake(take, json("scripts/motion/filmed/shot.json") as Shot);
  const hold = json("scripts/motion/filmed/hold.json") as { contact: number; frames: Array<{ frame: number; seen: { toe: [number, number]; angle_deg: number } | null }> };
  const CM = 175;
  const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;

  it("the bat where the tracing's own outline of it is: its angle and its toe", () => {
    const toe: number[] = [];
    const angle: number[] = [];
    fit.poses.forEach((p, i) => {
      const seen = hold.frames[i]!.seen;
      if (!seen) return;
      const [h, t] = [p.bat_handle!, p.bat_toe!];
      toe.push(Math.hypot(t[0] - seen.toe[0], t[1] - seen.toe[1]) * CM);
      angle.push(Math.abs(((((Math.atan2(t[1] - h[1], t[0] - h[0]) * 180) / Math.PI - seen.angle_deg) % 360) + 540) % 360 - 180));
    });
    expect(toe.length).toBeGreaterThan(35);
    expect(mean(toe)).toBeLessThan(2); // before: 6.2 on average
    expect(Math.max(...toe)).toBeLessThan(8); // one frame of the downswing, where the bat blurs
    expect(mean(angle)).toBeLessThan(0.6); // before: 2.8
    expect(Math.max(...angle)).toBeLessThan(2);
  });
  it("neither wrist nor forearm goes past what an arm can do, on any frame or between them", () => {
    for (let t = fit.times[0]!; t <= fit.times[fit.times.length - 1]!; t += 1 / 120) expect(Math.max(...Object.values(poseStrain(poseAt(fit, t).pose)!)), `${t}`).toBeLessThan(6);
  });
  it("the face and the bat's speed never jump", () => {
    const dt = 1 / 240;
    let prev: Pose | null = null;
    let speed: number | null = null;
    for (let t = fit.times[0]!; t <= fit.times[fit.times.length - 1]!; t += dt) {
      const p = poseAt(fit, t).pose;
      if (prev) {
        expect(angleDeg(prev.bat_face!, p.bat_face!), `face at ${t}`).toBeLessThan(8);
        const now = angleDeg(sub(prev.bat_toe!, prev.bat_handle!), sub(p.bat_toe!, p.bat_handle!)) / dt;
        // Its speed changes smoothly, but at the ball itself, where the blade really does stop short.
        if (speed !== null && Math.abs(t - take.events.contact!) > 0.01) expect(Math.abs(now - speed), `speed at ${t}`).toBeLessThan(100);
        speed = now;
      }
      prev = p;
    }
  });
  it("stays inside the picture from the stance to the end of the stroke, the bat's toe too", () => {
    for (let t = FILMED.from; t <= FILMED.to; t += 1 / 60) for (const [k, q] of Object.entries(FILMED.poseAt(t))) {
      if (!q || k === "bat_face") continue;
      const [x, y] = toScreen(HOME_VIEW, q);
      expect(x, `${k} at ${t}`).toBeGreaterThan(6);
      expect(x, `${k} at ${t}`).toBeLessThan(HOME_VIEW.W - 6);
      expect(y, `${k} at ${t}`).toBeGreaterThan(6);
    }
  });
  it("meets the ball on the frame the clip shows", () => {
    expect(take.events.contact).toBeCloseTo(hold.contact / 29.97, 2);
  });
});

// The owner, 2026-12-27: "Bat is wrongly depicted with motion. Opening the face of bat even before attempting to shot.
// It's incorrect." The face had looked 45 degrees to the off side from the stance on and up to 70 on the way down.
describe("the bat's face stays straight", () => {
  /** How far the face looks to the off side, degrees: 0 for a straight bat. */
  const open = (p: Pose) => (Math.asin(p.bat_face![2]) * 180) / Math.PI;
  it.each(SHOTS_IN_MOTION.map((s) => [s.id, s] as const))("%s: never opened before the ball, and at the bowler when it comes", (_, s) => {
    const [top, , contact] = s.moments.map((m) => m.t) as [number, number, number];
    for (let t = s.from; t <= contact; t += 1 / 60) {
      // At the top of the backlift the wrists turn it a little; in the stance and on the way to the ball they don't.
      const most = t < top - 0.25 ? 25 : t < top + 0.2 ? 45 : t < contact - 0.08 ? 35 : 20;
      expect(Math.abs(open(s.poseAt(t))), `at ${t.toFixed(2)} s`).toBeLessThan(most);
      // Behind him the face looks at the ground, not at the sky.
      const p = s.poseAt(t);
      const dir = unit(sub(p.bat_toe!, p.bat_handle!))!;
      if (dir[0] < -0.6) expect(dot(p.bat_face!, [0, 1, 0]), `at ${t.toFixed(2)} s`).toBeLessThan(0);
    }
    expect(Math.abs(open(s.poseAt(contact)))).toBeLessThan(10);
    expect(s.poseAt(contact).bat_face![0]).toBeGreaterThan(0.75);
  });
});
