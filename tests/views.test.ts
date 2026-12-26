import { describe, expect, it } from "vitest";
import { analyze } from "@/engine/analyze";
import { FIXTURE_SPECS, fixture } from "@/engine/fixtures";
import { generate } from "@/engine/fixtures/generate";
import { plainSummary } from "@/engine/summary";
import { decodeRaw, encodeRaw, quantise } from "@/engine/tracks-codec";
import type { CaptureObservation } from "@/engine/types";
import { FRONTAL_WITHHELD } from "@/engine/frontal";

const opts = { analysisId: "a", createdAt: "2026-10-01T00:00:00.000Z" };

describe("front-on capture", () => {
  const p = analyze(quantise(fixture("front_on_ffd")), opts);
  it("is analysed along the pitch and says which measures it cannot see", () => {
    expect(p.camera_view).toBe("front_on");
    expect(p.limitations.map((l) => l.id)).toContain("lim_view");
    for (const id of ["contact_ahead_of_knee", "bat_speed_contact", "ball_exit_speed"]) {
      const m = p.metrics.find((x) => x.id === id);
      if (m) expect(m.status).toBe("not_measured");
    }
    expect(p.delivery.bounceDistanceM).toBeNull();
  });
  it("withholds forward distances and in-line angles: the 3D estimate behind them isn't reliable", () => {
    for (const id of FRONTAL_WITHHELD) {
      const m = p.metrics.find((x) => x.id === id);
      expect(m?.status, id).toBe("not_measured");
      expect(m?.value, id).toBeNull();
      expect(m?.reason, id).toMatch(/side-on camera/);
    }
  });
  it("grades the sideways checks this view sees", () => {
    for (const id of ["balance_over_feet", "head_falling_away"]) expect(p.metrics.find((m) => m.id === id)?.inRange, id).not.toBeNull();
  });
  it.each(["front_on", "behind"] as const)("never grades how far the bat leaned (%s): only its sideways tilt shows, so a straight bat read as too upright", (view) => {
    const spec = FIXTURE_SPECS.find((f) => f.key === "front_on_ffd")!;
    const q = analyze(generate({ ...spec.options, view }), opts);
    expect(q.analysis_status).toBe("valid");
    const bat = q.metrics.find((m) => m.id === "bat_angle_contact")!;
    expect(bat.status).not.toBe("not_measured");
    expect([bat.range, bat.inRange]).toEqual([null, null]);
    expect(bat.limitation).toMatch(/sideways tilt; its forward tilt is not visible\. It's shown but not graded\.$/);
    expect(q.priorities.map((x) => x.metricId)).not.toContain("bat_angle_contact");
    expect(q.strengths.map((x) => x.metricId)).not.toContain("bat_angle_contact");
    expect(plainSummary(q).lines.map((l) => l.text).join(" ")).not.toMatch(/bat/i);
  });
  it("round-trips the 3D estimate through the track codec", () => {
    const obs = fixture("front_on_ffd");
    const back = decodeRaw(encodeRaw(obs));
    expect(back.poseWorld).toHaveLength(obs.poseWorld!.length);
    const a = obs.poseWorld![50]![0]!;
    const b = back.poseWorld![50]![0]!;
    for (let k = 0; k < 3; k++) expect(Math.abs(a[k]! - b[k]!)).toBeLessThan(0.001);
  });
  it("still decodes side-on tracks that carry no 3D estimate", () => {
    // Tracks saved before the estimate was kept for every view have none.
    const { poseWorld: _w, ...old } = fixture("valid_ffd");
    void _w;
    const back = decodeRaw(encodeRaw(old));
    expect(back.poseWorld).toBeUndefined();
  });
});

describe("uncertain shot", () => {
  const p = analyze(fixture("occluded"), opts);
  it("shows ungraded body observations, never ranges or a score", () => {
    expect(p.analysis_status).toBe("uncertain_shot");
    expect(p.metrics).toHaveLength(0);
    expect(p.technique_index).toBeNull();
    expect(p.observations?.length).toBeGreaterThan(0);
    for (const m of p.observations!) {
      expect(m.range).toBeNull();
      expect(m.inRange).toBeNull();
      expect(m.limitation).toMatch(/Not graded/);
      expect(["bat_angle_contact", "bat_speed_contact", "ball_exit_speed", "decision_timing"]).not.toContain(m.id);
    }
  });
  it("a different shot gets no observations at all", () => {
    const pull = analyze(fixture("pull"), opts);
    expect(pull.analysis_status).toBe("invalid_for_requested_analysis");
    expect(pull.observations).toBeUndefined();
  });
});

/** Three stills cut from a video fixture: stance, front-foot plant and contact. */
function photoSet(): CaptureObservation {
  const v = fixture("valid_ffd");
  const frames = [0, 100, 106];
  return {
    ...v,
    id: "photos",
    media: { ...v.media, kind: "photo", fps: null, fpsSource: "unknown", durationMs: 0, frameCount: frames.length },
    t: frames.map(() => 0),
    body: frames.map((i) => v.body[i]!),
    vizDepth: undefined,
    bat: { source: "none", handle: frames.map(() => null), toe: frames.map(() => null) },
    ball: { source: "none", points: frames.map(() => null) },
    marks: { bounceFrame: null, contactFrame: null },
    photoPhases: ["stance", "stride", "contact"],
  };
}

describe("photo sets", () => {
  const p = analyze(photoSet(), opts);
  it("measures each photo on its own and checks the contact photo against the formula", () => {
    expect(p.mode).toBe("posture_screen");
    expect(p.analysis_status).toBe("uncertain_shot");
    expect(p.status_reason).toBe("photo_only");
    expect(p.photo_set).toHaveLength(3);
    expect(p.photo_set!.map((x) => x.phase)).toEqual(["stance", "stride", "contact"]);
    expect(p.headline).toMatch(/photo 3 of 3/);
    expect(p.position_check?.frame).toBe(2);
  });
  it("headline measures come from the photo tagged contact", () => {
    const knee = p.metrics.find((m) => m.id === "front_knee_flexion");
    const fromSet = p.photo_set![2]!.observations.find((m) => m.id === "front_knee_flexion");
    expect(knee?.value).toBe(fromSet?.value);
  });
  it("makes no shot, timing or ball claims, and no score", () => {
    expect(p.observed_shot).toBeNull();
    expect(p.events).toHaveLength(0);
    expect(p.technique_index).toBeNull();
    for (const ph of p.photo_set!) {
      for (const m of ph.observations) {
        expect(["stride_length", "bat_speed_contact", "decision_timing", "head_speed_contact", "ball_exit_speed"]).not.toContain(m.id);
      }
    }
  });
  it("the stance photo fails the stride check; the contact photo passes it", () => {
    const spread = (i: number) => p.photo_set![i]!.observations.find((m) => m.id === "foot_spread");
    expect(spread(0)?.inRange).toBe(false);
    expect(spread(2)?.inRange).toBe(true);
  });
  it("a stance photo and a contact photo give different knee angles", () => {
    const k = (i: number) => p.photo_set![i]!.observations.find((m) => m.id === "front_knee_flexion")?.value ?? null;
    expect(k(0)).not.toBeNull();
    expect(k(2)).not.toBeNull();
    expect(Math.abs(k(0)! - k(2)!)).toBeGreaterThan(5);
  });
});

describe("camera position guess", () => {
  const frames = (o: CaptureObservation, idx: number[]) =>
    idx.map((i) => ({ body: o.body[i]!, world: o.poseWorld![i]!, depth: [], people: 1, hip: null }));

  it("a phone of a pair has said where it stands: that settles an unclear picture, never a clear one", async () => {
    const { guessView, viewFor } = await import("@/lib/capture/view-guess");
    const { generate } = await import("@/engine/fixtures/generate");
    const { FIXTURE_SPECS } = await import("@/engine/fixtures");
    const spec = FIXTURE_SPECS.find((s) => s.key === "front_on_ffd")!.options;
    const g = guessView(frames(generate({ ...spec }), [20, 100]), "right")!;
    expect(viewFor({ ...g, view: "side_on", confident: false }, "front_on")).toBe("front_on");
    expect(viewFor({ ...g, view: "side_on", confident: true }, "front_on")).toBe("side_on");
    expect(viewFor({ ...g, view: "behind", confident: false }, null)).toBe("behind");
    expect(viewFor(null, "front_on")).toBe("front_on");
  });

  it("recognises the bowler's end and behind the batter from the stance", async () => {
    const { guessView } = await import("@/lib/capture/view-guess");
    const { generate } = await import("@/engine/fixtures/generate");
    const { FIXTURE_SPECS } = await import("@/engine/fixtures");
    const spec = FIXTURE_SPECS.find((s) => s.key === "front_on_ffd")!.options;
    for (const seed of [1, 2, 3, 4, 5]) {
      expect(guessView(frames(generate({ ...spec, seed }), [20, 100]), "right")?.view).toBe("front_on");
      expect(guessView(frames(generate({ ...spec, seed, view: "behind" }), [20, 100]), "right")?.view).toBe("behind");
      expect(guessView(frames(generate({ ...spec, seed, handedness: "left" }), [20, 100]), "left")?.view).toBe("front_on");
    }
  });
  it("needs no batting hand: a wrong hand or a mirrored clip still reads the same camera, and the hand comes out right", async () => {
    const { guessView } = await import("@/lib/capture/view-guess");
    const { generate } = await import("@/engine/fixtures/generate");
    const { FIXTURE_SPECS } = await import("@/engine/fixtures");
    const { JOINTS } = await import("@/engine/types");
    const spec = FIXTURE_SPECS.find((s) => s.key === "front_on_ffd")!.options;
    // A mirrored picture: x flips and the pose model's left and right swap; depth is unchanged.
    const swap = (j: string) => (j.startsWith("left_") ? j.replace("left_", "right_") : j.startsWith("right_") ? j.replace("right_", "left_") : j);
    const mirror = (o: CaptureObservation): CaptureObservation => ({
      ...o,
      body: o.body.map((b) => JOINTS.map((j) => b[JOINTS.indexOf(swap(j) as never)] ?? null).map((p) => (p ? ([1 - p[0], p[1], p[2]] as const) : p))),
      poseWorld: o.poseWorld!.map((w) => JOINTS.map((j) => w[JOINTS.indexOf(swap(j) as never)] ?? null).map((p) => (p ? ([-p[0], p[1], p[2], p[3]] as const) : p))),
    });
    for (const seed of [1, 2, 3]) {
      for (const view of ["front_on", "behind"] as const) {
        const o = generate({ ...spec, seed, view });
        for (const given of ["right", "left"] as const) {
          const g = guessView(frames(o, [20, 60, 100]), given);
          expect(g?.view, `${view} given ${given}`).toBe(view);
          expect(g?.handedness, `${view} given ${given}`).toBe("right");
          const m = guessView(frames(mirror(o), [20, 60, 100]), given);
          expect(m?.view, `mirrored ${view} given ${given}`).toBe(view);
          expect(m?.handedness, `mirrored ${view} given ${given}`).toBe("left");
        }
      }
    }
  });
});

// Two angles of one ball only: the second video's angle check (twoAngleView). The camera-angle
// guess itself, and its `confident`, are what every other flow reads, and stay as they were.
describe("two angles of one ball: the angle check", () => {
  const front = (e: Partial<import("@/lib/capture/view-guess").ViewEvidence>, confident = false) =>
    ({
      view: "front_on" as const,
      bowlerSide: "right" as const,
      confident,
      handedness: null,
      evidence: { depthRatio: 1.5, headFacing: 0.11, headAgree: 1, frontNearer: 0.19, headClear: true, sideClear: true, ...e },
    });
  it("takes the athlete's front clip as the front angle when depth alone falls just short", async () => {
    const { twoAngleView } = await import("@/lib/capture/view-guess");
    // Read on their phone just under the confident 1.6, the head facing the camera by 11 cm.
    expect(twoAngleView(front({}), "front_on")).toBe(true);
    expect(twoAngleView(front({ depthRatio: 1.57 }), "front_on")).toBe(true);
    // Never as the side angle.
    expect(twoAngleView(front({}), "side_on")).toBe(false);
  });
  it("still refuses an angled camera or a guess without both clear signs", async () => {
    const { twoAngleView } = await import("@/lib/capture/view-guess");
    expect(twoAngleView(front({ depthRatio: 1.1 }), "front_on")).toBe(false); // about 40° off the bowler's end
    expect(twoAngleView(front({ headFacing: 0.05 }), "front_on")).toBe(false); // the head barely faces the camera
    expect(twoAngleView(front({ headClear: false }), "front_on")).toBe(false);
    expect(twoAngleView(front({ sideClear: false }), "front_on")).toBe(false);
    expect(twoAngleView(front({ frontNearer: -0.19 }), "front_on")).toBe(false); // the front side farther: behind
    expect(twoAngleView({ ...front({}), view: "behind" }, "front_on")).toBe(false);
    expect(twoAngleView(null, "front_on")).toBe(false);
  });
  it("side-on only when confident; a confident guess always counts", async () => {
    const { twoAngleView } = await import("@/lib/capture/view-guess");
    const side = { ...front({ depthRatio: 0.5 }), view: "side_on" as const };
    expect(twoAngleView(side, "side_on")).toBe(false);
    expect(twoAngleView({ ...side, confident: true }, "side_on")).toBe(true);
    expect(twoAngleView(front({ depthRatio: 1.8 }, true), "front_on")).toBe(true);
  });
});
