// The fit that turned the owner's filmed front-foot defence into one body moving (src/lib/motion/fit.ts), run here on the
// kept clip as scripts/motion/examples.mjs runs it. What the app plays was worked out from it once and is held to a
// body, and to the ground, in tests/examples.test.ts.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { angleDeg, distance, sub } from "@/engine/rig";
import { fitTake, frameAt, poseAt } from "@/lib/motion/fit";
import { FILMED } from "@/lib/motion/moving";
import type { Shot, Take } from "@/lib/motion/types";

const read = <T,>(f: string) => JSON.parse(readFileSync(`scripts/motion/filmed/${f}.json`, "utf8")) as T;
const [take, shot] = [read<Take>("take"), read<Shot>("shot")];
const fit = fitTake(take, shot);

describe("the filmed front-foot defence, fitted", () => {
  it("has limbs of one length left and right, and neither arm goes straight to reach the bat", () => {
    // The side-on clip read the far (back) arm 6% short; held to that, it went straight at contact (148 degrees).
    for (const bone of ["upper", "fore", "thigh", "shin"] as const) expect(fit.lengths[bone].front).toBe(fit.lengths[bone].back);
    const p = poseAt(fit, take.events.contact!).pose;
    for (const s of ["front", "back"] as const) expect(180 - angleDeg(sub(p[`${s}_elbow`], p[`${s}_shoulder`]), sub(p[`${s}_wrist`], p[`${s}_elbow`]))).toBeLessThan(140);
  });
  it("is what the app plays: the same body, moment for moment", () => {
    for (let t = FILMED.from; t <= FILMED.to; t += 0.05) {
      const [kept, fitted] = [FILMED.poseAt(t), poseAt(fit, t).pose];
      // The drawn body's own bones differ a little from the clip's (lib/batter-build.ts).
      for (const j of ["head", "front_ankle", "back_ankle", "bat_handle"] as const) expect(distance(kept[j]!, fitted[j]!) * 175, `${j} at ${t.toFixed(2)}`).toBeLessThan(12);
    }
  });
  it("is never fitted as another shot, nor without its moments", () => {
    expect(() => fitTake({ ...take, shot: "pull" }, shot)).toThrow();
    const { contact: _contact, ...rest } = take.events;
    void _contact;
    expect(() => fitTake({ ...take, events: rest }, shot)).toThrow();
  });
  it("finds a time between two frames, however they are spaced", () => {
    expect(frameAt([0, 0.033, 0.07, 0.1], 0.05)).toEqual({ i: 1, k: (0.05 - 0.033) / (0.07 - 0.033) });
  });
});
