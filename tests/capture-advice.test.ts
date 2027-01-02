import { describe, expect, it } from "vitest";
import { fixture } from "@/engine/fixtures";
import { assessCapture, UNSEEN_ADVICE, whyUnseen } from "@/engine/quality";
import { J, type CaptureObservation } from "@/engine/types";

// What a batter is told when the whole body wasn't seen. Match clips filmed from the boundary were told to "move the camera
// back" when the batter was already tiny (2027-01-01).

const clip = fixture("valid_ffd");
const moved = (f: (p: readonly [number, number, number], j: number) => readonly [number, number, number] | null): CaptureObservation => ({
  ...clip,
  body: clip.body.map((b) => b.map((p, j) => (p ? (f(p as readonly [number, number, number], j) as never) : p))),
});
const advice = (obs: CaptureObservation, px?: number) => assessCapture(obs, px ?? null).checks.find((c) => c.id === "chk_body_visible")!;
const FEET = [J.left_ankle, J.right_ankle, J.left_heel, J.right_heel, J.left_foot, J.right_foot] as number[];

describe("what to change when the whole batter wasn't seen", () => {
  it("feet outside the picture: move back", () => {
    const c = advice(moved((p, j) => (FEET.includes(j) ? [p[0], 1.05, 0.1] : p)));
    expect([c.status, c.correction]).toEqual(["fail", UNSEEN_ADVICE.cut_off]);
  });
  it("a batter far away whose feet can't be made out: closer, never back", () => {
    const c = advice(moved((p, j) => [0.5 + (p[0] - 0.5) * 0.15, 0.5 + (p[1] - 0.5) * 0.15, FEET.includes(j) ? 0.1 : p[2]]), 120);
    expect([c.status, c.correction]).toEqual(["fail", UNSEEN_ADVICE.small]);
  });
  it("found in the video but the body never read: what was found decides, and it isn't called nobody", () => {
    const none = moved(() => null);
    expect(whyUnseen(none)).toBe("no_one");
    expect(whyUnseen(none, 90)).toBe("small");
    expect(whyUnseen(none, 600)).toBe("unclear");
  });
  it("the advice never changes whether the recording is accepted", () => {
    for (const px of [null, 90, 600]) expect(assessCapture(clip, px).status).toBe(assessCapture(clip).status);
  });
});
