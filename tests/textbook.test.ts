// "Try this" is shown as the thing to copy, so it must be right: every check Aline grades, in its
// range, for both shots and both hands. And it is played for the batter's own hand, never mirrored.

import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { distance } from "@/engine/rig";
import { textbookShot } from "@/lib/textbook";

const SHOTS = ["front_foot_defence", "back_foot_defence"] as const;
const HANDS = ["right", "left"] as const;

describe("the textbook shot", () => {
  for (const shot of SHOTS)
    for (const hand of HANDS) {
      const s = textbookShot(shot, hand);
      const contact = s.payload.events.find((e) => e.type === "contact")!.frame;
      it(`is a confirmed ${shot}, ${hand}-handed, with every graded check in its range`, () => {
        expect(s.payload.analysis_status).toBe("valid");
        expect(s.payload.requested_shot).toBe(shot);
        expect(s.payload.metrics.filter((m) => m.inRange === false).map((m) => `${m.id} ${m.value}`)).toEqual([]);
        expect(s.payload.metrics.filter((m) => m.inRange).length).toBeGreaterThanOrEqual(shot === "front_foot_defence" ? 18 : 8);
      });

      it(`is played by a ${hand}-handed batter, ${shot}`, () => {
        // Side-on from their off side, the bowler is on the right of a right-hander's picture and the left of a left-hander's.
        const p = s.track.poses[contact]!;
        expect(s.track.flip).toBe(hand === "left" ? -1 : 1);
        expect(p.front_ankle[0]).toBeGreaterThan(p.back_ankle[0]);
        expect(s.payload.handedness).toBe(hand);
      });

      it(`has a body's own proportions at contact, ${shot}, ${hand}-handed`, () => {
        const p = s.track.poses[contact]!;
        const middle = p.front_shoulder.map((x, i) => (x + p.back_shoulder[i]!) / 2) as [number, number, number];
        // From the shoulders to the nose: 0.13 to 0.21 of a batter's height, chin up to head well forward.
        expect(distance(p.head, middle)).toBeGreaterThan(0.12);
        expect(distance(p.head, middle)).toBeLessThan(0.215);
        for (const side of ["front", "back"] as const) {
          const arm = distance(p[`${side}_shoulder`], p[`${side}_elbow`]) + distance(p[`${side}_elbow`], p[`${side}_wrist`]);
          expect(arm).toBeGreaterThan(0.26);
          expect(arm).toBeLessThan(0.4);
        }
      });
    }

  it("is read by no part of the analysis", () => {
    for (const f of readdirSync("src/engine").filter((x) => x.endsWith(".ts"))) expect(readFileSync(`src/engine/${f}`, "utf8"), f).not.toMatch(/lib\/textbook/);
  });
});
