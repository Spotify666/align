import { describe, expect, it } from "vitest";
import { analyze } from "@/engine/analyze";
import { bfdScript, ffdScript } from "@/engine/fixtures";
import { exampleShot, type Attempt, type ExampleShot } from "@/engine/fixtures/examples";
import { generate } from "@/engine/fixtures/generate";
import { J, type TargetShot } from "@/engine/types";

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
  // What the body model does with a real batter leaning over the ball from the side: the far shoulder is read too near the
  // other (in the owner's own clip the gap halves by contact), which looked like the whole body turning, as in a pull.
  it("a front-foot defence is still one when leaning over the ball closes the shoulders up in the picture", () => {
    const { played, ball } = exampleShot("front_foot_defence");
    for (const handedness of ["right", "left"] as const) {
      const obs = generate({ id: "m", label: "m", seed: 3, fps: 30, durationS: 2, statureM: 1.75, handedness, view: "side_on", played, script: { ...ffdScript(), ball }, withBat: false, withBall: false });
      const [near, far] = handedness === "right" ? [J.left_shoulder, J.right_shoulder] : [J.right_shoulder, J.left_shoulder];
      const body = obs.body.map((b, i) => b.map((p, j) => (j === far && p && b[near] && obs.t[i]! > 750 ? ([b[near][0] + (p[0] - b[near][0]) * 0.35, p[1], p[2]] as const) : p)));
      const p = analyze({ ...obs, body }, { analysisId: "m", createdAt: "2026-01-01T00:00:00.000Z" });
      expect(p.analysis_status, `${handedness}: ${p.status_reason}`).toBe("valid");
    }
  });
  it("a back-foot defence is accepted every time from the side", () => {
    each((view, fps, marked) => {
      if (view === "side_on") expect(accepted("back_foot_defence", "back_foot_defence", view, fps, marked), `${fps} ${marked}`).toBe(SEEDS);
    });
  });
});
