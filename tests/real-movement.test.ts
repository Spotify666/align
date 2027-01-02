import { describe, expect, it } from "vitest";
import { analyze } from "@/engine/analyze";
import { analyzeUnchosen } from "@/engine/identify";
import { exampleShot, type Attempt, type ExampleShot } from "@/engine/fixtures/examples";
import { backFootFormula } from "@/engine/backfoot-formula";
import { buildScene } from "@/engine/scene";
import { population } from "@/engine/fixtures/population";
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
      id: "m", label: "m", seed, fps, durationS: 2, statureM: 1.75, handedness: seed % 2 ? "right" : "left", view,
      script: { played, ball }, ...MARKED[marked],
    });
    if (analyze({ ...obs, target: asked }, { analysisId: "m", createdAt: "2026-01-01T00:00:00.000Z" }).analysis_status === "valid") n++;
  }
  return n;
}
/** The same recording, stopped after its first n frames. */
function endingAt(whole: ReturnType<typeof generate>, n: number): ReturnType<typeof generate> {
  const fps = whole.media.fps ?? 30;
  const cut = <T,>(xs: T[]) => xs.slice(0, n);
  return { ...whole, t: cut(whole.t), body: cut(whole.body), body3d: whole.body3d && cut(whole.body3d), vizDepth: whole.vizDepth && cut(whole.vizDepth), poseWorld: whole.poseWorld && cut(whole.poseWorld), bat: { ...whole.bat, handle: cut(whole.bat.handle), toe: cut(whole.bat.toe) }, ball: { ...whole.ball, points: cut(whole.ball.points) }, media: { ...whole.media, frameCount: n, durationMs: Math.max(1300, (n / fps) * 1000) } };
}
const each = (f: (view: (typeof VIEWS)[number], fps: number, marked: Marked) => void) => {
  for (const view of VIEWS) for (const fps of FPS) for (const marked of Object.keys(MARKED) as Marked[]) f(view, fps, marked);
};

// A club player's defence in the nets had been called a drive, its hands stopped and low (2027-01-02).
describe("a drive, named from the body alone", { timeout: 60000 }, () => {
  it("is never named when the hands were seen to stop at the ball", () => {
    for (const c of population(160, 11)) {
      const p = analyze(c.obs, { analysisId: "m", createdAt: "2026-01-01T00:00:00.000Z" });
      if (p.observed_shot?.label !== "front_foot_drive" || c.evidence === "full") continue;
      const bat = backFootFormula(buildScene(c.obs), null, { view: c.view })!.checks.find((k) => k.id === "dead_bat");
      expect(bat?.pass, c.id).not.toBe(true);
    }
  });
});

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
      const obs = generate({ id: "m", label: "m", seed: 3, fps: 30, durationS: 2, statureM: 1.75, handedness, view: "side_on", script: { played, ball }, withBat: false, withBall: false });
      const [near, far] = handedness === "right" ? [J.left_shoulder, J.right_shoulder] : [J.right_shoulder, J.left_shoulder];
      const body = obs.body.map((b, i) => b.map((p, j) => (j === far && p && b[near] && obs.t[i]! > 750 ? ([b[near][0] + (p[0] - b[near][0]) * 0.35, p[1], p[2]] as const) : p)));
      const p = analyze({ ...obs, body }, { analysisId: "m", createdAt: "2026-01-01T00:00:00.000Z" });
      expect(p.analysis_status, `${handedness}: ${p.status_reason}`).toBe("valid");
    }
  });
  // Real footage found both (2027-01-01): a coach's cover drive filmed from the side passed, and a match defence whose clip
  // cut away 0.3 s after contact was called a drive.
  it("hands that finish high and stay there are never confirmed as a defence from the body alone", () => {
    const { played, ball } = exampleShot("front_foot_defence");
    for (const view of ["side_on", "front_on"] as const) for (const fps of [30, 60]) {
      const obs = generate({ id: "m", label: "m", seed: 3, fps, durationS: 2.6, statureM: 1.75, handedness: "right", view, script: { played, ball }, withBat: false, withBall: false });
      const ys = obs.body.map((b) => b[J.nose]?.[1] ?? NaN).filter(Number.isFinite);
      const feet = Math.max(...obs.body.map((b) => b[J.left_ankle]?.[1] ?? 0));
      const tall = feet - Math.min(...ys);
      // The swing goes on after the estimated contact: both hands up by about a third of height, and kept there.
      const from = (analyze(obs, { analysisId: "m", createdAt: "2026-01-01T00:00:00.000Z" }).events.find((e) => e.type === "contact")?.tMs ?? 0) + 400;
      const arms = [J.left_wrist, J.right_wrist, J.left_elbow, J.right_elbow];
      const body = obs.body.map((b, i) => b.map((q, j) => (q && arms.includes(j as never) ? ([q[0], q[1] - 0.35 * tall * Math.min(1, Math.max(0, (obs.t[i]! - from) / 200)), q[2]] as const) : q)));
      const p = analyze({ ...obs, body }, { analysisId: "m", createdAt: "2026-01-01T00:00:00.000Z" });
      expect(p.analysis_status, `${view} ${fps}`).not.toBe("valid");
    }
  });
  it("a drive is not named when the clip stops before the hands show one", () => {
    for (const shot of ["front_foot_defence", "drive"] as const) for (const view of VIEWS) for (const fps of FPS) {
      const { played, ball } = exampleShot(shot);
      const whole = generate({ id: "m", label: "m", seed: 3, fps, durationS: 2, statureM: 1.75, handedness: "right", view, script: { played, ball }, withBat: false, withBall: false });
      const contact = analyze(whole, { analysisId: "m", createdAt: "2026-01-01T00:00:00.000Z" }).events.find((e) => e.type === "contact")!.frame;
      const n = Math.min(whole.body.length, contact + Math.round(0.15 * fps));
      const obs = endingAt(whole, n);
      const p = analyze(obs, { analysisId: "m", createdAt: "2026-01-01T00:00:00.000Z" });
      expect(p.observed_shot?.label, `${shot} ${view} ${fps}: ${p.status_reason}`).not.toBe("front_foot_drive");
    }
  });
  // A coach stepping back and across while he talked, the bat held still, was confirmed as a back-foot defence (2027-01-02).
  it("the feet and body of a defence with no downswing are never confirmed as one", () => {
    const at = { analysisId: "m", createdAt: "2026-01-01T00:00:00.000Z" };
    const arms = [J.left_wrist, J.right_wrist, J.left_elbow, J.right_elbow];
    const wrong: string[] = [];
    let confirmed = 0;
    for (const shot of ["front_foot_defence", "back_foot_defence"] as const) for (const handedness of ["right", "left"] as const) for (const fps of [30, 60]) for (const seed of [1, 2, 3]) {
      const { played, ball } = exampleShot(shot);
      const obs = { ...generate({ id: "m", label: "m", seed, fps, durationS: 2, statureM: 1.75, handedness, view: "side_on", script: { played, ball }, withBat: false, withBall: false }), target: shot };
      if (analyze(obs, at).analysis_status === "valid") confirmed++;
      const hips = (b: (typeof obs.body)[number]) => [0, 1].map((k) => (b[J.left_hip]![k]! + b[J.right_hip]![k]!) / 2);
      // The hands stay in front of the waist, where they end up in the shot, all the way through.
      const end = obs.body[Math.round(1.1 * fps)]!;
      const from = hips(end);
      const body = obs.body.map((b) => b.map((q, j) => (q && end[j] && arms.includes(j as never) ? ([hips(b)[0]! + end[j]![0] - from[0]!, hips(b)[1]! + end[j]![1] - from[1]!, q[2]] as const) : q)));
      const p = analyzeUnchosen({ ...obs, body }, at).payload;
      const asked = analyze({ ...obs, body }, at);
      for (const r of [p, asked]) if (r.analysis_status === "valid") wrong.push(`${shot} ${handedness} ${fps} ${seed}: ${r.requested_shot}`);
    }
    expect(confirmed).toBe(24);
    expect(wrong).toEqual([]);
  });
  // A match defence lost sight of just before the ball arrived was called "a back-foot shot, not a front-foot defence" (2027-01-02).
  it("a defence lost sight of as the ball arrives is not said to be another shot", () => {
    const at = { analysisId: "m", createdAt: "2026-01-01T00:00:00.000Z" };
    const wrong: string[] = [];
    for (const c of population(400, 11)) {
      if ((c.family !== "ffd" && c.family !== "bfd") || c.evidence === "full") continue;
      const contact = analyze(c.obs, at).events.find((e) => e.type === "contact");
      if (!contact) continue;
      for (const after of [-0.2, -0.1, 0, 0.05]) {
        const p = analyzeUnchosen(endingAt(c.obs, contact.frame + Math.round(after * c.fps)), at).payload;
        if (p.analysis_status === "invalid_for_requested_analysis") wrong.push(`${c.id} ${c.view} ${c.fps} ${after}: ${p.observed_shot?.display}`);
      }
    }
    // 111 before. Three are left, at 240 frames a second, where contact is guessed over half a second early: this may shrink, never grow.
    expect(wrong.length, wrong.join("\n")).toBeLessThanOrEqual(3);
    expect(wrong.join()).not.toMatch(/drive/i);
  });
  // The hands can come down before or after the ball is there, and the ball's moment was then guessed wrong: a real defence filmed upright
  // couldn't be told (films of a known movement, 2027-01-02). From the side its definition settles it (byDefinition, analyze.ts).
  it("a front-foot defence whose hands are early is still one, and a drive whose hands are early or late still isn't", () => {
    const arms = [J.left_wrist, J.right_wrist, J.left_elbow, J.right_elbow];
    const count = (shot: ExampleShot, moves: number[]) => {
      let n = 0;
      for (const handedness of ["right", "left"] as const) for (const fps of [30, 60]) for (const early of moves) for (let seed = 1; seed <= 3; seed++) {
        const { played, ball } = exampleShot(shot);
        const obs = generate({ id: "m", label: "m", seed, fps, durationS: 2.2, statureM: 1.75, handedness, view: "side_on", script: { played, ball }, withBat: false, withBall: false });
        const body = obs.body.map((b, i) => b.map((q, j) => (arms.includes(j as never) ? (obs.body[Math.max(0, Math.min(obs.body.length - 1, i + Math.round(early * fps)))]![j] ?? q) : q)));
        if (analyze({ ...obs, body }, { analysisId: "m", createdAt: "2026-01-01T00:00:00.000Z" }).analysis_status === "valid") n++;
      }
      return n;
    };
    expect(count("front_foot_defence", [0.1, 0.2, 0.4])).toBe(36);
    expect(count("drive", [-0.2, -0.1, 0.1, 0.2, 0.3, 0.4])).toBe(0);
  });
  // After the front foot has landed the tracker can misread it for a frame, or take one leg for the other: the foot then
  // "landed" at the misread frame, and the batter was told to land it sooner.
  it("a front foot misread for a frame after it has landed has not landed late", () => {
    const { played, ball } = exampleShot("front_foot_defence");
    const legs = ["knee", "ankle", "heel", "foot"] as const;
    for (const handedness of ["right", "left"] as const) for (const fps of [30, 60]) {
      const obs = generate({ id: "m", label: "m", seed: 3, fps, durationS: 2, statureM: 1.75, handedness, view: "side_on", script: { played, ball }, withBat: false, withBall: false });
      const read = (body: typeof obs.body) => {
        const p = analyze({ ...obs, body }, { analysisId: "m", createdAt: "2026-01-01T00:00:00.000Z" });
        const of = (id: string) => p.metrics.find((m) => m.id === id)?.value;
        return { status: p.analysis_status, landed: obs.t[p.line!.arrivals!.foot.frame!]!, spread: of("sync_spread"), stride: of("stride_length"), knee: of("line_knee") };
      };
      const [front, back] = handedness === "right" ? ["left", "right"] as const : ["right", "left"] as const;
      const at = obs.t.findIndex((t) => t >= 880);
      const swapped = obs.body.map((b, i) => {
        if (i !== at && i !== at + 1) return b;
        const c = [...b];
        for (const part of legs) [c[J[`${front}_${part}`]], c[J[`${back}_${part}`]]] = [b[J[`${back}_${part}`]]!, b[J[`${front}_${part}`]]!];
        return c;
      });
      const leapt = obs.body.map((b, i) => (i === at ? b.map((p, j) => (p && legs.some((part) => j === J[`${front}_${part}`]) ? ([p[0] - 0.06, p[1] - 0.06, p[2]] as const) : p)) : b));
      const clean = read(obs.body);
      for (const [what, body] of [["legs swapped", swapped], ["foot misread", leapt]] as const) {
        const got = read(body);
        expect(got.status, what).toBe("valid");
        expect(Math.abs(got.landed - clean.landed), `${what}, ${handedness}, ${fps}: landed`).toBeLessThanOrEqual(40);
        expect(got.spread, `${what}, ${handedness}, ${fps}: together`).toBeLessThanOrEqual(150);
        expect(Math.abs(got.knee! - clean.knee!), `${what}, ${handedness}, ${fps}: line`).toBeLessThan(0.03);
      }
    }
  });
  it("a back-foot defence is accepted every time from the side", () => {
    each((view, fps, marked) => {
      if (view === "side_on") expect(accepted("back_foot_defence", "back_foot_defence", view, fps, marked), `${fps} ${marked}`).toBe(SEEDS);
    });
  });
});
