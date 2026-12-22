import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Pose } from "@/engine/pose-model";
import { ARM_RANGE, GRIP, angleDeg, armTurn, batFrame, distance, dot, gripPoint, handleInHands, naturalArm, perpTo, restFace, sub, unit, type V3 } from "@/engine/rig";
import { mannequinParts } from "@/lib/mannequin";
import { fitTake, poseAt } from "@/lib/motion/fit";
import type { Shot, Take } from "@/lib/motion/types";
import { cameraFor, HOME_FRAME, toScreen, VIEW_YAW } from "@/lib/motion/view";

// How the bat is held (2026-12-22, the owner: "the motion… near the hands, wrist, along with bat
// dynamics still seem off", then "the forearm angle twist still doesn't align… check the right
// forearm"). Each fault that was found has its own check here.

const json = (p: string) => JSON.parse(readFileSync(p, "utf8"));

describe("an arm's turn, as anatomy counts it", () => {
  // A right arm facing the bowler's end (+x), the elbow bent square: shoulder above the elbow.
  const base = { shoulder: [0, 0.17, 0] as V3, elbow: [0, 0, 0] as V3, wrist: [0.15, 0, 0] as V3, grip: [0.2, 0, 0] as V3, side: "back" as const };
  it("is 0 with the thumb beside the upper arm, +90 palm up, -90 palm down, and 180 the way no arm goes", () => {
    expect(armTurn({ ...base, dir: [0, 1, 0] }).turn).toBeCloseTo(0, 6);
    expect(armTurn({ ...base, dir: [0, 0, 1] }).turn).toBeCloseTo(90, 6); // a right hand's thumb to its right: palm up
    expect(armTurn({ ...base, dir: [0, 0, -1] }).turn).toBeCloseTo(-90, 6);
    expect(Math.abs(armTurn({ ...base, dir: [0, -1, 0] }).turn)).toBeCloseTo(180, 6);
    // The top hand (a right-hander's left) counts the other way round.
    expect(armTurn({ ...base, side: "front", dir: [0, 0, 1] }).turn).toBeCloseTo(-90, 6);
  });
  it("reads the wrist bent back as positive for both hands", () => {
    // Thumb up; a right hand's palm looks to its left (-z here), so bent back it points to its right.
    const right = armTurn({ ...base, dir: [0, 1, 0], grip: [0.15 + 0.05 * Math.cos(0.5), 0, 0.05 * Math.sin(0.5)] });
    expect(right.back).toBeCloseTo((0.5 * 180) / Math.PI, 4);
    const left = armTurn({ ...base, side: "front", dir: [0, 1, 0], grip: [0.15 + 0.05 * Math.cos(0.5), 0, -0.05 * Math.sin(0.5)] });
    expect(left.back).toBeCloseTo((0.5 * 180) / Math.PI, 4);
  });
  it("finds a hold a real arm can make where the straight-wristed one can't be", () => {
    // Contact of a front-foot defence: the forearm level toward the bowler, the bat down and back.
    const o = { shoulder: [0, 0.13, 0] as V3, upper: 0.17, fore: 0.15, grip: [0.13, -0.02, 0.1] as V3, dir: unit([-0.4, -0.8, 0.45])!, side: "back" as const };
    const arm = naturalArm({ ...o, face: batFrame(o.dir).face, wristHint: [0.09, 0, 0.08], elbowHint: [-0.05, -0.02, 0], preferred: [0, -1, 0] });
    const a = armTurn({ ...o, elbow: arm.elbow, wrist: arm.wrist });
    for (const k of ["back", "side", "turn"] as const) {
      expect(a[k], k).toBeGreaterThan(ARM_RANGE.back[k][0] - 5);
      expect(a[k], k).toBeLessThan(ARM_RANGE.back[k][1] + 5);
    }
    expect(distance(o.shoulder, arm.elbow)).toBeCloseTo(o.upper, 9);
    expect(distance(arm.elbow, arm.wrist)).toBeCloseTo(o.fore, 9);
    expect(distance(arm.wrist, o.grip)).toBeCloseTo(GRIP.hand, 9);
  });
});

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
  const take = json("public/motion/takes/real-ffd-side.json") as Take;
  const fit = fitTake(take, json("public/motion/shots/front_foot_defence.json") as Shot);
  const hold = json("public/art/motion-ffd-hold.json") as { contact: number; frames: Array<{ frame: number; seen: { toe: [number, number]; angle_deg: number } | null }> };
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
    let most = 0;
    for (let t = fit.times[0]!; t <= fit.times[fit.times.length - 1]!; t += 1 / 120) {
      const p = poseAt(fit, t).pose;
      const dir = sub(p.bat_toe!, p.bat_handle!);
      for (const side of ["front", "back"] as const) {
        const a = armTurn({ shoulder: p[`${side}_shoulder`], elbow: p[`${side}_elbow`], wrist: p[`${side}_wrist`], grip: gripPoint(p.bat_handle!, unit(dir)!, side), dir, side });
        most = Math.max(most, Math.abs(a.turn));
        if (side === "back") expect(a.back, `${t}`).toBeLessThan(ARM_RANGE.back.back[1] + 5);
      }
    }
    expect(most).toBeLessThan(95); // before: 179
  });
  it("the gloves, the face and the bat's speed never jump", () => {
    const dt = 1 / 240;
    const glove = (p: Pose, s: "front" | "back"): V3 => {
      const d = unit(sub(p.bat_toe!, p.bat_handle!))!;
      const g = gripPoint(p.bat_handle!, d, s);
      return unit(perpTo(sub(mannequinParts(p).find((x) => x.key === `${s}-palm`)!.b, g), d))!;
    };
    let prev: Pose | null = null;
    let speed: number | null = null;
    for (let t = fit.times[0]!; t <= fit.times[fit.times.length - 1]!; t += dt) {
      const p = poseAt(fit, t).pose;
      if (prev) {
        for (const s of ["front", "back"] as const) expect(angleDeg(glove(prev, s), glove(p, s)), `${s} glove at ${t}`).toBeLessThan(8); // before: 177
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
    const camera = cameraFor({ ...HOME_FRAME, yaw: VIEW_YAW.source, pitch: 0 });
    for (const t of fit.times) {
      const p = poseAt(fit, t).pose;
      for (const [k, q] of Object.entries(p)) {
        if (!q || k === "bat_face") continue;
        const [x, y] = toScreen(camera, q);
        expect(x, `${k} at ${t}`).toBeGreaterThan(6);
        expect(x, `${k} at ${t}`).toBeLessThan(HOME_FRAME.W - 6);
        expect(y, `${k} at ${t}`).toBeGreaterThan(6);
      }
    }
  });

  it("meets the ball on the frame the landing's tracing stops on", () => {
    expect(take.events.contact).toBeCloseTo(hold.contact / 29.97, 2);
  });
});
