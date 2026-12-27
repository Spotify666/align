// The batter drawn as a whole person: held to the picture it stands in for (every joint lands where
// the tracker had it, from every camera position and for both hands), to the generator's truth in
// depth, and to what smoothing for the eye may and may not do.
import { describe, expect, it } from "vitest";
import { FIXTURE_SPECS } from "@/engine/fixtures";
import { exampleShot } from "@/engine/fixtures/examples";
import { generate } from "@/engine/fixtures/generate";
import { GRIP, distance, gripPoint, sub, type V3 } from "@/engine/rig";
import { semanticToJoint, type SemanticJoint } from "@/engine/scene";
import { J, JOINTS, type CaptureObservation } from "@/engine/types";
import { asFilmed, batterTrack, standsAt, turnedTo, type View } from "@/lib/batter-track";
import { toScreen } from "@/lib/motion/view";
import { BONES } from "@/engine/pose-model";

const base = { statureM: 1.75, durationS: 2, fps: 60, seed: 5, include3d: true } as const;
const clip = (o: Partial<Parameters<typeof generate>[0]>): CaptureObservation => generate({ ...base, id: "t", label: "t", handedness: "right", script: exampleShot("front_foot_defence"), ...o } as Parameters<typeof generate>[0]);
const FILMED = [
  ["side-on", {}],
  ["side-on, left-handed", { handedness: "left" }],
  ["from the bowler's end", { view: "front_on" }],
  ["from the bowler's end, left-handed", { view: "front_on", handedness: "left" }],
  ["from behind", { view: "behind" }],
  ["back foot, side-on", { script: exampleShot("back_foot_defence") }],
] as Array<[string, Partial<Parameters<typeof generate>[0]>]>;
const PARTS: SemanticJoint[] = ["head", "front_shoulder", "back_shoulder", "front_hip", "back_hip", "front_knee", "back_knee", "front_ankle", "back_ankle", "front_foot", "back_heel"];
const v3 = (f: (k: 0 | 1 | 2) => number): V3 => [f(0), f(1), f(2)];
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

describe("the batter as a whole person", () => {
  it.each(FILMED)("stands where the picture has them: %s", (_, o) => {
    const obs = clip({ ...o, include3d: false });
    const t = batterTrack(obs);
    const size = { w: 640, h: 640 / (obs.media.width / obs.media.height) };
    // Any part of the picture, at its own shape.
    for (const view of [{ x: 0, y: 0, w: 1, h: 1 }, { x: 0.2, y: 0.15, w: 0.6, h: 0.6 }] as View[]) {
      const camera = asFilmed(t, view, size);
      const off: number[] = [];
      t.poses.forEach((p, i) => {
        if (!p) return;
        for (const part of PARTS) {
          const q = obs.body[i]![J[semanticToJoint(part, t.scene.front)]];
          if (!q) continue;
          const [x, y] = toScreen(camera, p[part]);
          off.push(Math.hypot(x - ((q[0] - view.x) / view.w) * size.w, y - ((q[1] - view.y) / view.h) * size.h) / camera.scale);
        }
      });
      expect(off.length).toBeGreaterThan(500);
      // He has a person's own bones, not the tracker's points joined up, and stands on the ground, which a lens at
      // the end of the pitch doesn't show (lib/batter-stand.ts): from the side within 2% of his height, from an end 3%.
      const along = "view" in o;
      expect(median(off)).toBeLessThan(along ? 0.03 : 0.02);
      expect(Math.max(...off)).toBeLessThan(along ? 0.11 : 0.08);
    }
  });

  it.each(FILMED)("holds the true pose: %s", (_, o) => {
    const obs = clip(o);
    const t = batterTrack(obs);
    expect(t.depth).toBe("seen");
    const f = Math.round(obs.body.length * 0.45);
    const p = t.poses[f]!;
    // Against the generator's own joints, each from the middle of the hips, in body heights. Along the
    // pitch a lens makes what is nearer bigger, which a flat drawing can't undo.
    const truth = (part: SemanticJoint) => obs.body3d![f]![J[semanticToJoint(part, t.scene.front)]]!;
    const hips = v3((k) => (truth("front_hip")[k] + truth("back_hip")[k]) / 2);
    const mine = v3((k) => (p.front_hip[k] + p.back_hip[k]) / 2);
    for (const part of PARTS) {
      const q = truth(part);
      expect(distance(sub(p[part], mine), [(q[0] - hips[0]) / 1.75, (q[1] - hips[1]) / 1.75, (q[2] - hips[2]) / 1.75]), part).toBeLessThan(o.view === "behind" ? 0.07 : 0.06); // behind, the near foot is the back one, and the lens makes the most of it
    }
    // The front foot is nearer the bowler, whichever hand and wherever the camera stood.
    expect(p.front_foot[0]).toBeGreaterThan(p.back_foot[0]);
  });

  it("takes depth from one camera's estimate when that is all there is, and says so", () => {
    const obs = clip({ include3d: false });
    const t = batterTrack(obs);
    expect(t.depth).toBe("estimated");
    const f = Math.round(obs.body.length * 0.45);
    const p = t.poses[f]!;
    const q = clip({}).body3d![f]!;
    const side = (part: SemanticJoint) => q[J[semanticToJoint(part, t.scene.front)]]![2] / 1.75;
    // Which shoulder is nearer the camera is right, and by about how much.
    expect(p.back_shoulder[2] - p.front_shoulder[2]).toBeCloseTo(side("back_shoulder") - side("front_shoulder"), 1);
  });

  it("puts both hands on a bat that was followed, and leaves them where they are without one", () => {
    const t = batterTrack(clip({}));
    for (const p of t.poses) {
      if (!p?.bat_handle || !p.bat_toe) continue;
      const dir = sub(p.bat_toe, p.bat_handle);
      const along = v3((k) => dir[k] / Math.hypot(...dir));
      for (const side of ["front", "back"] as const) {
        const off = distance(p[`${side}_wrist`], gripPoint(p.bat_handle, along, side));
        expect(off).toBeGreaterThan(GRIP.hand * 0.55);
        expect(off).toBeLessThan(GRIP.hand * 1.45);
      }
    }
    const none = batterTrack(clip({ withBat: false }));
    expect(none.poses.some((p) => p?.bat_handle)).toBe(false);
  });

  it("puts in a joint the tracker lost, near where it was, and names it", () => {
    const obs = clip({ include3d: false });
    const elbow = J[semanticToJoint("front_elbow", "left")];
    const f = 50;
    const lost: CaptureObservation = { ...obs, body: obs.body.map((b, i) => (i >= f - 8 && i <= f + 8 ? b.map((q, j) => (j === elbow ? null : q)) : b)) };
    const [t, whole] = [batterTrack(lost), batterTrack(obs)];
    expect(t.hidden[f]).toContain("front_elbow");
    expect(whole.hidden[f]).not.toContain("front_elbow");
    expect(t.poses[f]).not.toBeNull();
    expect(distance(t.poses[f]!.front_elbow, whole.poses[f]!.front_elbow)).toBeLessThan(0.15);
    // A frame with nobody in it has nobody drawn in it.
    const empty = batterTrack({ ...obs, body: obs.body.map((b, i) => (i > 70 ? JOINTS.map(() => null) : b)) });
    expect(empty.poses[100]).toBeNull();
    expect(empty.poses[40]).not.toBeNull();
  });

  it("turns round without a bone changing length or the batter leaving the picture", () => {
    const t = batterTrack(clip({}));
    const p = t.poses[60]!;
    const size = { w: 400, h: 400 };
    for (const yaw of [0, 60, 90, 180, 275]) {
      const c = turnedTo(t, standsAt(t), size, 280, yaw, 10);
      for (const part of PARTS) {
        const [x, y] = toScreen(c, p[part]);
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(400);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(400);
      }
      for (const [a, b] of BONES) {
        const [u, v] = [toScreen(c, p[a]), toScreen(c, p[b])];
        expect(Math.hypot(u[0] - v[0], u[1] - v[1])).toBeLessThanOrEqual(distance(p[a], p[b]) * 280 + 1e-6);
      }
    }
  });
});

/** RMS of the second difference: frame-to-frame trembling. */
function trembling(xs: Array<readonly number[] | null>) {
  let sum = 0;
  let count = 0;
  for (let i = 1; i < xs.length - 1; i++) {
    const [a, b, c] = [xs[i - 1], xs[i], xs[i + 1]];
    if (!a || !b || !c) continue;
    a.forEach((_, k) => (sum += (a[k]! - 2 * b[k]! + c[k]!) ** 2));
    count++;
  }
  return Math.sqrt(sum / Math.max(1, count));
}

describe("smoothing for the eye only", () => {
  const obs = generate({ ...(FIXTURE_SPECS.find((s) => s.key === "valid_ffd")!.options as Parameters<typeof generate>[0]) });
  const t = batterTrack(obs);
  const aspect = obs.media.width / obs.media.height;
  /** A tracked point in the same body heights, unsmoothed. */
  const raw = (q: readonly [number, number, number] | null) => (q ? [(q[0] * aspect) / t.picture.tall, q[1] / t.picture.tall] : null);

  it("takes out most of the trembling, without lagging", () => {
    for (const part of ["head", "front_wrist", "front_ankle", "back_knee"] as SemanticJoint[]) {
      const j = J[semanticToJoint(part, t.scene.front)];
      expect(trembling(t.poses.map((p) => (p ? [p[part][0], p[part][1]] : null)))).toBeLessThan(trembling(obs.body.map((b) => raw(b[j]!))) / 3);
    }
    expect(trembling(t.ball)).toBeLessThan(trembling(obs.ball.points.map(raw)) / 2);
  });

  it("keeps the ball's gaps as gaps, and its bounce sharp", () => {
    obs.ball.points.forEach((q, i) => expect(!!t.ball[i]).toBe(!!q));
    const lowest = Math.min(...t.ball.flatMap((b) => (b ? [b[1]] : [])));
    expect(lowest).toBeLessThan(0.07);
  });
});
