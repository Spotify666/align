// The ring and the arrow on a report's pictures, held to the engine: a part is pushed out of its
// range, the arrow is asked for, the part is moved by it, and the same check is read again with the
// engine's own code. It must come out in range, from the side and from both ends, for both hands.
import { describe, expect, it } from "vitest";
import { lineSummary, measureAlignment } from "@/engine/alignment";
import { analyze, type AnalyzeOptions } from "@/engine/analyze";
import { backFootMetrics, backFootSummary, measureBackFoot } from "@/engine/backfoot";
import { estimateDelivery } from "@/engine/delivery";
import { mirror } from "@/engine/eval/transforms";
import { detectEvents } from "@/engine/events";
import { extractFeatures } from "@/engine/features";
import { exampleShot } from "@/engine/fixtures/examples";
import { generate } from "@/engine/fixtures/generate";
import { frontalMetrics } from "@/engine/frontal";
import { computeMetrics } from "@/engine/metrics";
import { RANGE_SOURCE } from "@/engine/registry";
import { buildScene, semanticToJoint, type SemanticJoint } from "@/engine/scene";
import { fixOf, plainSummary } from "@/engine/summary";
import { J, type AnalysisPayload, type CaptureObservation, type ImgPoint, type Metric } from "@/engine/types";
import { SAMPLE_ORDER, sampleAnalysis } from "@/lib/demo";
import { fixMark, markOf } from "@/lib/shot-mark";

const OPTS: AnalyzeOptions = { analysisId: "t", createdAt: "2026-01-01T00:00:00.000Z" };
const base = { statureM: 1.75, durationS: 2, fps: 60, seed: 5, noise: 0.0005 } as const;
type Options = Parameters<typeof generate>[0];
const front = (o: Partial<Options> = {}) => generate({ ...base, id: "f", label: "f", handedness: "right", script: exampleShot("front_foot_defence"), ...o } as Options);
const back = (o: Partial<Options> = {}): CaptureObservation => ({ ...generate({ ...base, id: "b", label: "b", handedness: "right", script: exampleShot("back_foot_defence"), ...o } as Options), target: "back_foot_defence" });
const FILMED: Array<[string, (make: (o?: Partial<Options>) => CaptureObservation) => CaptureObservation]> = [
  ["side-on", (make) => make()],
  ["side-on, left-handed", (make) => make({ handedness: "left" })],
  ["side-on, from the other side", (make) => mirror(make())],
  ["from the bowler's end", (make) => make({ view: "front_on" })],
  ["from the bowler's end, left-handed", (make) => make({ view: "front_on", handedness: "left" })],
  ["from behind", (make) => make({ view: "behind" })],
];

const contactOf = (p: AnalysisPayload) => p.events.find((e) => e.type === "contact")!.frame;

/** The shot's own analysis `p` with every check read again at the same contact, whatever was done to the body since. */
function read(p: AnalysisPayload, obs: CaptureObservation): AnalysisPayload {
  const contact = contactOf(p);
  const scene = buildScene(obs);
  if (obs.target === "back_foot_defence") {
    const r = measureBackFoot(scene, contact, obs.camera.view, obs.athlete.handedness, { contactKnown: true, fixedReference: true })!;
    return { ...p, metrics: backFootMetrics(r, scene), back_foot: backFootSummary(r) };
  }
  const events = detectEvents(obs, scene);
  const seen = events.byType.contact!;
  events.byType.contact = { ...seen, frame: contact, confidence: 0.9 };
  const delivery = estimateDelivery(scene, events);
  const al = measureAlignment(scene, contact, obs.camera.view, obs.athlete.handedness, { contactKnown: true })!;
  const metrics: Metric[] = [...computeMetrics({ scene, events, features: extractFeatures(scene, events, delivery), delivery, tier: obs.tier, alignment: al }), ...(scene.plane === "frontal" ? frontalMetrics(scene, contact, RANGE_SOURCE) : [])];
  return { ...p, metrics, line: lineSummary(al) };
}

/**
 * The clip with some parts moved on the picture by so many body heights (right, up). With `landing`
 * (a foot, and the frame it had landed by) the foot goes the same way as it did, further or less
 * far: a step is read against where the foot stood.
 */
function moved(obs: CaptureObservation, parts: ReadonlyArray<SemanticJoint | "ball" | "handle">, by: readonly [number, number], landing?: { foot: SemanticJoint; frame: number }): CaptureObservation {
  const scene = buildScene(obs);
  const aspect = obs.media.width / obs.media.height;
  const tall = scene.toImage({ f: 0, u: 0 })[1] - scene.toImage({ f: 0, u: scene.stature })[1];
  const step = landing && J[semanticToJoint(landing.foot, scene.front)];
  const x = (i: number) => obs.body[i]?.[step!]?.[0] ?? 0;
  const gone = (i: number) => (landing ? Math.max(0, Math.min(1, (x(i) - x(0)) / (x(landing.frame) - x(0)))) : 1);
  const shift = (q: ImgPoint, i: number): ImgPoint => (q ? [q[0] + (gone(i) * by[0] * tall) / aspect, q[1] - by[1] * tall, q[2]] : q);
  const js = parts.flatMap((s) => (s === "ball" || s === "handle" ? [] : [J[semanticToJoint(s, scene.front)] as number]));
  return {
    ...obs,
    body: obs.body.map((row, i) => row.map((q, j) => (js.includes(j) ? shift(q, i) : q))),
    bat: { ...obs.bat, handle: obs.bat.handle.map((q, i) => (parts.includes("handle") ? shift(q, i) : q)) },
    ball: { ...obs.ball, points: obs.ball.points.map((q, i) => (parts.includes("ball") ? shift(q, i) : q)) },
  };
}

const metric = (p: AnalysisPayload, id: string) => p.metrics.find((m) => m.id === id);
const HANDS: SemanticJoint[] = ["front_wrist", "back_wrist"];
const HIPS: SemanticJoint[] = ["front_hip", "back_hip"];
const SHOULDERS: SemanticJoint[] = ["front_shoulder", "back_shoulder"];
const FRONT_FOOT: SemanticJoint[] = ["front_ankle", "front_foot", "front_heel"];
const BACK_FOOT: SemanticJoint[] = ["back_ankle", "back_foot", "back_heel"];
/** Which parts go with each check, and whether they are pushed along the picture or up it. */
const FRONT_CHECKS: Array<[string, Array<SemanticJoint | "ball" | "handle">, "along" | "up"]> = [
  ["line_head", ["head"], "along"],
  ["line_shoulder", ["front_shoulder"], "along"],
  ["line_knee", ["front_knee"], "along"],
  ["stride_length", FRONT_FOOT, "along"],
  ["hands_ahead_of_knee", HANDS, "along"],
  ["contact_ahead_of_knee", ["ball"], "along"],
  ["bat_angle_contact", ["handle"], "along"],
  ["front_knee_flexion", ["front_knee"], "along"],
  ["back_knee_extension", ["back_knee"], "along"],
  ["trunk_inclination", SHOULDERS, "along"],
  ["weight_forward", [...HIPS, ...SHOULDERS], "along"],
  ["balance_over_feet", ["head", ...HIPS, ...SHOULDERS, "front_knee", "back_knee"], "along"],
];
const BACK_CHECKS: typeof FRONT_CHECKS = [
  ["bfd_back_step", BACK_FOOT, "along"],
  ["bfd_feet_gap", FRONT_FOOT, "along"],
  ["bfd_head", ["head"], "along"],
  ["bfd_tall", ["head"], "up"],
  ["bfd_elbow", ["front_elbow"], "up"],
  ["bfd_hands_eyes", HANDS, "along"],
];

describe("the arrow ends where the check is right", () => {
  for (const [shot, make, checks] of [["front foot", front, FRONT_CHECKS], ["back foot", back, BACK_CHECKS]] as const)
    it.each(FILMED)(`${shot}, %s`, (_, film) => {
      const obs = film(make);
      const p0 = analyze(obs, OPTS);
      const right = read(p0, obs);
      let tried = 0;
      for (const [id, parts, way] of checks) {
        const m = metric(right, id);
        if (!m || m.status === "not_measured" || !m.range) continue;
        const landing = id === "stride_length" ? { foot: "front_ankle" as const, frame: contactOf(p0) } : id === "bfd_back_step" ? { foot: "back_ankle" as const, frame: contactOf(p0) } : undefined;
        for (const push of [-0.45, -0.25, -0.12, 0.12, 0.25, 0.45]) {
          const wrong = moved(obs, parts, way === "up" ? [0, push] : [push, 0], landing);
          // Pushed past what a body can do, the engine takes it for a zoom.
          if (buildScene(wrong).cameraMoving) continue;
          const p = read(p0, wrong);
          const off = metric(p, id)!;
          if (off.status === "not_measured" || off.inRange !== false) continue;
          // A front foot that never went forward has no landing to move.
          if (id === "stride_length" && off.value! < 0.05) continue;
          const mark = markOf(p, wrong, id);
          const how = `${id} ${off.value} (${off.range!.lo} to ${off.range!.hi}), pushed ${push}`;
          expect(mark, how).not.toBeNull();
          if (!mark!.move) continue; // too small to see, or a bat seen end-on
          const after = metric(read(p0, moved(wrong, parts, mark!.move, landing)), id)!;
          expect(after.inRange, `${how}: moved ${mark!.move.map((x) => x.toFixed(3))}, reads ${after.value}`).toBe(true);
          tried++;
        }
      }
      expect(tried).toBeGreaterThan(8);
    });
});

describe("what is ringed", () => {
  it("is the part the words name, on the frame it was read from", () => {
    const obs = front();
    const p0 = analyze(obs, OPTS);
    const wrong = moved(obs, ["head"], [-0.3, 0]);
    const mark = markOf(read(p0, wrong), wrong, "line_head")!;
    expect(mark.at).toEqual(["head"]);
    expect(mark.frame).toBe(contactOf(p0));
    expect(mark.move![0]).toBeGreaterThan(0.1); // toward the bowler, who is on the right
    expect(mark.move![1]).toBe(0);
  });

  it("has no arrow on a check that was right, and nothing for one that wasn't read", () => {
    const { obs, payload } = sampleAnalysis("valid_ffd")!;
    for (const m of payload.metrics) {
      const mark = markOf(payload, obs, m.id);
      if (m.status === "not_measured") expect(mark, m.id).toBeNull();
      else if (m.inRange !== false && mark) expect(mark.move, m.id).toBeNull();
    }
  });

  it("points a part that came late to where it got to, on the frame it should have been there", () => {
    const obs = front();
    const p = read(analyze(obs, OPTS), obs);
    const a = p.line!.arrivals!;
    const late = Math.min(obs.body.length - 1, a.foot.frame! + 18);
    const slow: AnalysisPayload = {
      ...p,
      line: { ...p.line!, arrivals: { ...a, shoulder: { ...a.shoulder, frame: late, ms: 300 } } },
      metrics: p.metrics.map((m) => (m.id === "sync_spread" ? { ...m, value: 300, inRange: false } : m)),
    };
    const mark = markOf(slow, obs, "sync_spread")!;
    expect(mark.at).toEqual(["front_shoulder"]);
    expect(mark.frame).toBe(a.foot.frame);
  });

  it("says the same as the summary, on every sample", () => {
    let marked = 0;
    for (const key of SAMPLE_ORDER) {
      const { obs, payload } = sampleAnalysis(key)!;
      const fix = fixOf(payload);
      const said = plainSummary(payload, { mediaKind: obs.media.kind }).lines.find((l) => l.kind === "fix");
      expect(!!fix, key).toBe(!!said);
      const mark = fixMark(payload, obs);
      if (!fix) expect(mark, key).toBeNull();
      else {
        expect(mark, key).not.toBeNull();
        expect(mark!.metricId).toBe(fix.id);
        expect(mark!.frame).toBeLessThan(obs.body.length);
        marked++;
      }
    }
    expect(marked).toBeGreaterThan(2);
  });
});
