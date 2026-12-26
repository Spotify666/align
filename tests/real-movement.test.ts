import { describe, expect, it } from "vitest";
import { analyze } from "@/engine/analyze";
import { bfdScript, ffdScript } from "@/engine/fixtures";
import { exampleShot, type Attempt, type ExampleShot } from "@/engine/fixtures/examples";
import { generate } from "@/engine/fixtures/generate";
import type { TargetShot } from "@/engine/types";

// A real batter's own movement (src/engine/fixtures/examples.ts), filmed every way a phone may film it: from each
// camera position, at the frame rates phones record, with the ball and bat marked or not, by either hand, twelve times
// over with different tracking noise. The scripted movements the other gates use missed what this found (2026-12-26): at
// 30 frames a second, with the ball marked and not the bat, a drive passed as a defence half the time.

const VIEWS = ["side_on", "front_on", "behind"] as const;
const FPS = [30, 60, 120] as const;
const MARKED = { "ball and bat": {}, bat: { withBall: false }, ball: { withBat: false }, neither: { withBat: false, withBall: false } } as const;
type Marked = keyof typeof MARKED;
const SEEDS = 12;

/** How many of the twelve were accepted as the shot asked for. */
function accepted(shot: ExampleShot, asked: TargetShot, view: (typeof VIEWS)[number], fps: number, marked: Marked, attempt?: Attempt): number {
  const { played, ball } = exampleShot(shot, attempt);
  let n = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const obs = generate({
      id: "m", label: "m", seed, fps, durationS: 2, statureM: 1.75, handedness: seed % 2 ? "right" : "left", view, played,
      script: { ...(shot === "back_foot_defence" ? bfdScript() : ffdScript()), ball }, ...MARKED[marked],
    });
    if (analyze({ ...obs, target: asked }, { analysisId: "m", createdAt: "2026-01-01T00:00:00.000Z" }).analysis_status === "valid") n++;
  }
  return n;
}
const each = (f: (view: (typeof VIEWS)[number], fps: number, marked: Marked) => void) => {
  for (const view of VIEWS) for (const fps of FPS) for (const marked of Object.keys(MARKED) as Marked[]) f(view, fps, marked);
};

describe("a real movement, however it was filmed", { timeout: 60000 }, () => {
  it.each([
    ["drive", "front_foot_defence"], ["drive", "back_foot_defence"],
    ["back_foot_defence", "front_foot_defence"], ["front_foot_defence", "back_foot_defence"],
  ] as const)("a %s is never accepted as a %s", (shot, asked) => {
    const wrong: string[] = [];
    each((view, fps, marked) => {
      const n = accepted(shot, asked, view, fps, marked);
      if (n) wrong.push(`${view} ${fps} fps, ${marked} marked: ${n} of ${SEEDS}`);
    });
    expect(wrong).toEqual([]);
  });
  it("a front-foot defence is accepted every time from the side and from the bowler's end", () => {
    each((view, fps, marked) => {
      if (view !== "behind") expect(accepted("front_foot_defence", "front_foot_defence", view, fps, marked), `${view} ${fps} ${marked}`).toBe(SEEDS);
    });
  });
  it("a back-foot defence is accepted every time from the side", () => {
    each((view, fps, marked) => {
      if (view === "side_on") expect(accepted("back_foot_defence", "back_foot_defence", view, fps, marked), `${fps} ${marked}`).toBe(SEEDS);
    });
  });
});
