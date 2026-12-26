// The samples a visitor can open, and the example player behind "your usual" and Progress: made-up recordings of a
// real batter's own movement (src/engine/fixtures/examples.ts), each answered by the real analysis. DEMO DATA, worked
// out while the site is built.
import type { CompareReference } from "@/components/report/evidence-viewer";
import { analyze } from "@/engine/analyze";
import { buildBaseline, compareToBaseline } from "@/engine/baseline";
import { tooSmallAndShaky } from "@/engine/fixtures";
import { exampleShot } from "@/engine/fixtures/examples";
import { generate, type GenerateOptions } from "@/engine/fixtures/generate";
import { quantise } from "@/engine/tracks-codec";
import type { CaptureObservation } from "@/engine/types";
import { SAMPLES } from "./sample-names";

const CREATED = "2026-10-01T09:00:00.000Z";

export interface SampleSpec {
  key: string;
  title: string;
  options: GenerateOptions;
  target?: CaptureObservation["target"];
  /** What happened to the recording afterwards. */
  mutate?: (obs: CaptureObservation) => CaptureObservation;
}

const common = { statureM: 1.75, durationS: 2, fps: 120, handedness: "right" } as const;
/** One thing to fix: the head and the upper body left behind the line. */
const ATTEMPT = exampleShot("front_foot_defence", { back: 12, head: 24 });
export const SAMPLE_SPECS: SampleSpec[] = [
  { key: "valid_ffd", title: "Front-foot defence, from the side", options: { ...common, id: "fx_valid_ffd", label: "Front-foot defence", seed: 11, script: ATTEMPT } },
  { key: "front_on_ffd", title: "Front-foot defence, from the bowler's end", options: { ...common, id: "fx_front_on_ffd", label: "Front-foot defence, bowler's end", seed: 13, script: ATTEMPT, view: "front_on" } },
  // Another thing to fix: the front foot left out in front.
  { key: "valid_bfd", title: "Back-foot defence, from the side", target: "back_foot_defence", options: { ...common, id: "fx_valid_bfd", label: "Back-foot defence", seed: 11, script: exampleShot("back_foot_defence", { foot: 0.2 }) } },
  { key: "front_on_bfd", title: "Back-foot defence, from the bowler's end", target: "back_foot_defence", options: { ...common, id: "fx_front_on_bfd", label: "Back-foot defence, bowler's end", seed: 13, script: exampleShot("back_foot_defence"), withBat: false, view: "front_on" } },
  { key: "left_handed", title: "A left-hander's front-foot defence", options: { ...common, id: "fx_left_handed", label: "Left-handed defence", seed: 11, handedness: "left", script: ATTEMPT } },
  { key: "drive", title: "A drive", options: { ...common, id: "fx_drive", label: "Front-foot drive", seed: 33, script: exampleShot("drive") } },
  { key: "ffd_as_bfd", title: "A front-foot defence, checked as a back-foot one", target: "back_foot_defence", options: { ...common, id: "fx_ffd_as_bfd", label: "Front-foot defence", seed: 21, script: exampleShot("front_foot_defence") } },
  {
    key: "occluded",
    title: "Someone stood in the way",
    options: {
      ...common, id: "fx_occluded", label: "Defence, hidden at the ball", seed: 44, script: ATTEMPT, maxPeople: 2,
      occlusion: { fromT: 0.82, toT: 1.02, joints: ["left_knee", "left_ankle", "left_heel", "left_foot", "right_knee", "right_ankle"], dropBat: true, dropBall: true },
    },
  },
  { key: "capture_failed", title: "Too small and too shaky", options: { ...common, fps: 30, id: "fx_capture_failed", label: "Shaky low-resolution clip", seed: 88, script: ATTEMPT }, mutate: tooSmallAndShaky },
  { key: "photo", title: "A photo of a front-foot defence", options: { ...common, id: "fx_photo", label: "Photo of a forward defence", seed: 55, script: ATTEMPT, photoAtContact: true, withBall: false, withBat: false } },
];

const filmed = new Map<string, CaptureObservation>();
export function sampleAnalysis(key: string) {
  const spec = SAMPLE_SPECS.find((s) => s.key === key);
  if (!spec) return null;
  let obs = filmed.get(key);
  if (!obs) {
    const raw = generate(spec.options);
    obs = quantise({ ...(spec.mutate ? spec.mutate(raw) : raw), ...(spec.target ? { target: spec.target } : {}) });
    filmed.set(key, obs);
  }
  return { spec, obs, payload: analyze(obs, { analysisId: `sample_${key}`, createdAt: CREATED }) };
}

/** The first sample with where every joint was in space too, for the drawing to scale on the Science page. */
export function sampleInSpace() {
  const obs = generate({ ...SAMPLE_SPECS[0]!.options, include3d: true });
  return { obs, payload: analyze(obs, { analysisId: "sample_in_space", createdAt: CREATED }) };
}

/** An example player's earlier front-foot defences, each a little different: how far the head gets over the ball, how long the step is. */
export function exampleSeries(count = 8): CaptureObservation[] {
  return Array.from({ length: count }, (_, k) => {
    const wobble = (a: number, b: number) => a + ((((k * 7919) % 13) / 12) * 2 - 1) * b;
    return generate({ ...common, id: `fx_baseline_${k + 1}`, label: `Earlier delivery ${k + 1}`, seed: 100 + k, script: exampleShot("front_foot_defence", { back: wobble(4, 4), foot: wobble(0, 0.05) }) });
  });
}

let cachedBaseline: ReturnType<typeof buildBaseline> | null = null;
let cachedSeries: CaptureObservation[] | null = null;
export function demoBaseline() {
  if (!cachedBaseline) {
    cachedSeries = exampleSeries(8).map(quantise);
    const payloads = cachedSeries.map((o, i) => analyze(o, { analysisId: `baseline_${i + 1}`, createdAt: `2026-09-${String(10 + i * 2).padStart(2, "0")}T18:00:00.000Z` }));
    cachedBaseline = buildBaseline(payloads, { version: 1, createdAt: "2026-09-28T00:00:00.000Z" });
  }
  return { baseline: cachedBaseline, series: cachedSeries! };
}

export function sampleWithBaseline(key: string) {
  const s = sampleAnalysis(key);
  if (!s) return null;
  // The demo baseline and comparison clips are front-foot defences.
  if (s.payload.requested_shot !== "front_foot_defence") return { ...s, comparisons: [], reference: null };
  const { baseline, series } = demoBaseline();
  const comparisons = compareToBaseline(s.payload, baseline);
  const refObs = series[0]!;
  const refPayload = analyze(refObs, { analysisId: "ref", createdAt: CREATED });
  const c1 = s.payload.events.find((e) => e.type === "contact")?.frame;
  const c2 = refPayload.events.find((e) => e.type === "contact")?.frame;
  // Only a comparable shot: same camera position and handedness, both with a contact.
  const comparable = c1 !== undefined && c2 !== undefined && s.payload.camera_view === refPayload.camera_view && s.payload.handedness === refPayload.handedness;
  const reference: CompareReference | null = comparable
    ? { obs: refObs, payload: refPayload, label: "An earlier example", recordedAt: "2026-09-10T18:00:00.000Z", contactSelf: c1, contactRef: c2 }
    : null;
  return { ...s, comparisons, reference };
}

/** The samples, in the order they are listed. */
export const SAMPLE_ORDER = SAMPLES.flatMap((group) => group.items.map((item) => item.key));
