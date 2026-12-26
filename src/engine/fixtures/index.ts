// The required fixtures (MASTER_BUILD_PROMPT §Required fixtures). All DEMO DATA.

import type { CaptureObservation } from "../types";
import { generate, type GenerateOptions, type ScriptedShot } from "./generate";

type V3 = [number, number, number];
const H = 1.75;

// ---------- Shot scripts (right-handed, metres, seconds) ----------

const setupHands: V3 = [0.98, 0.92, 0.26];
const setupBat: V3 = [-0.22, -0.97, 0];
/**
 * A front-foot defence as the engine's validation population and metamorphic suite were built on, unchanged: its wrist
 * marks sit on the handle and an arm folds or stretches to meet them (docs/16; changing it would change the benchmark
 * the thresholds were judged against). Never shown to anyone: what is shown is a person's own movement (examples.ts).
 */
export function ffdScript(v: Partial<{ stride: number; headFwd: number; lean: number; contactAhead: number; hipDrop: number; sideLean: number; settle: number }> = {}): ScriptedShot {
  const stride = v.stride ?? 0.66;
  const plantF = 1.15 + stride;
  const contactF = plantF + 0.02 + (v.contactAhead ?? 0);
  return {
    frontAnkle: [
      [0, [1.15, 0.08, 0]],
      [0.5, [1.15, 0.08, 0]],
      [0.64, [1.15 + stride * 0.55, 0.16, -0.02]],
      [0.78, [plantF, 0.08, -0.03]],
      [2, [plantF, 0.08, -0.03]],
    ],
    backAnkle: [
      [0, [0.75, 0.08, 0]],
      [0.46, [0.72, 0.08, 0.01]],
      [2, [0.72, 0.08, 0.01]],
    ],
    hipC: [
      [0, [0.95, 0.88, 0.02]],
      [0.5, [0.95, 0.88, 0.02]],
      // Hips between the feet, the front shoulder over the front foot and the head over the
      // line of the ball, as in professionals' defences (KU CricShot 3D, see alignment.ts).
      [0.78, [1.2 + stride * 0.25, 0.84 - (v.hipDrop ?? 0.06), 0.01]],
      [0.86, [1.215 + stride * 0.28, 0.82 - (v.hipDrop ?? 0.06), 0.015]],
      [2, [1.215 + stride * 0.28, 0.83 - (v.hipDrop ?? 0.06), 0.015]],
    ],
    lean: [
      [0, 8],
      [0.5, 8],
      [0.84, v.lean ?? 24],
      [2, (v.lean ?? 24) - 2],
    ],
    sideLean: [
      [0, 12],
      [0.5, 12],
      [0.84, v.sideLean ?? 4],
      [2, v.sideLean ?? 4],
    ],
    shoulderYaw: [
      [0, 0],
      [0.9, 12],
      [2, 10],
    ],
    hipYaw: [
      [0, 0],
      [0.9, 8],
      [2, 8],
    ],
    headFwd: [
      [0, 0],
      [0.5, 0],
      [0.84, v.headFwd ?? 0.18],
      [2, (v.headFwd ?? 0.18) - 0.02],
    ],
    hands: [
      [0, setupHands],
      [0.5, setupHands],
      [0.7, [1.05, 1.18, 0.2]],
      [0.92, [contactF + 0.12, 0.92, 0.1]],
      // Real defences often lift the hands a little after the bottom of the downswing as
      // the face is presented and the ball deadened (settle, metres); a dead bat has none.
      [1.05, [contactF + 0.16, 0.92 + (v.settle ?? 0), 0.1]],
      [2, [contactF + 0.16, 0.93 + (v.settle ?? 0), 0.1]],
    ],
    batDir: [
      [0, setupBat],
      [0.5, setupBat],
      [0.7, [-0.5, 0.84, 0.2]],
      [0.92, [-0.18, -0.98, 0]],
      [1.05, [-0.15, -0.99, 0]],
      [2, [-0.15, -0.99, 0]],
    ],
    ball: { releaseT: 0.3, speed: 30, bounceF: 4.6, contactF, contactU: 0.36, lateral: 0.05, exit: [2.2, -1.2, 0.2], visible: true },
  };
}

export function driveScript(): ScriptedShot {
  const base = ffdScript({ stride: 0.68 });
  const contactF = 1.15 + 0.68 + 0.08;
  return {
    ...base,
    hands: [
      [0, setupHands],
      [0.5, setupHands],
      [0.68, [1.0, 1.32, 0.22]],
      [0.84, [1.5, 1.05, 0.16]],
      [0.92, [contactF + 0.15, 0.85, 0.08]],
      [1.0, [contactF + 0.75, 1.25, 0.0]],
      [1.12, [contactF + 0.55, 1.75, -0.1]],
      [2, [contactF + 0.45, 1.7, -0.1]],
    ],
    batDir: [
      [0, setupBat],
      [0.5, setupBat],
      [0.68, [-0.55, 0.8, 0.2]],
      [0.84, [-0.75, -0.6, 0.1]],
      [0.92, [-0.32, -0.95, 0]],
      [1.0, [0.65, -0.55, -0.1]],
      [1.12, [0.2, 0.95, -0.2]],
      [2, [-0.2, 0.97, -0.2]],
    ],
    shoulderYaw: [
      [0, 0],
      [0.92, 18],
      [1.15, 30],
      [2, 28],
    ],
    ball: { releaseT: 0.3, speed: 30, bounceF: 3.3, contactF, contactU: 0.27, lateral: 0.05, exit: [24, 0.8, 1.5], visible: true },
  };
}

export function pullScript(): ScriptedShot {
  return {
    frontAnkle: [
      [0, [1.15, 0.08, 0]],
      [0.5, [1.15, 0.08, 0]],
      [0.66, [1.1, 0.12, -0.15]],
      [0.76, [1.08, 0.08, -0.3]],
      [2, [1.08, 0.08, -0.3]],
    ],
    backAnkle: [
      [0, [0.75, 0.08, 0]],
      [0.46, [0.73, 0.08, 0.02]],
      [0.58, [0.58, 0.12, 0.15]],
      [0.68, [0.5, 0.08, 0.25]],
      [2, [0.5, 0.08, 0.25]],
    ],
    hipC: [
      [0, [0.95, 0.88, 0.02]],
      [0.5, [0.95, 0.88, 0.02]],
      [0.72, [0.78, 0.92, 0.0]],
      [2, [0.8, 0.92, -0.05]],
    ],
    lean: [
      [0, 8],
      [0.5, 8],
      [0.8, 4],
      [2, 2],
    ],
    sideLean: [
      [0, 12],
      [0.8, 6],
      [2, 4],
    ],
    shoulderYaw: [
      [0, 0],
      [0.55, 0],
      [0.82, 50],
      [0.95, 78],
      [2, 80],
    ],
    hipYaw: [
      [0, 0],
      [0.82, 35],
      [0.95, 55],
      [2, 55],
    ],
    headFwd: [
      [0, 0],
      [2, -0.02],
    ],
    hands: [
      [0, setupHands],
      [0.5, setupHands],
      [0.7, [0.9, 1.42, 0.3]],
      [0.8, [0.98, 1.2, 0.35]],
      [0.88, [0.8, 1.15, 0.3]],
      [1.0, [0.7, 1.35, -0.2]],
      [1.12, [0.62, 1.55, -0.35]],
      [2, [0.6, 1.5, -0.35]],
    ],
    batDir: [
      [0, setupBat],
      [0.5, setupBat],
      [0.7, [-0.4, 0.88, 0.25]],
      [0.8, [0.1, 0.35, 0.93]],
      [0.88, [0.36, 0.12, -0.93]],
      [1.0, [0.2, 0.55, -0.8]],
      [1.12, [-0.3, 0.9, -0.3]],
      [2, [-0.35, 0.9, -0.25]],
    ],
    ball: { releaseT: 0.3, speed: 32, bounceF: 10.2, contactF: 1.12, contactU: 1.27, lateral: -0.1, exit: [-2.5, 1.2, -20], visible: true },
  };
}

/**
 * Back-foot defence: back foot back toward the stumps, front foot drawn back toward it, tall
 * body, dead bat met at waist-to-chest height. Defaults are the textbook shot; the options
 * vary technique (metres for a 1.75 m batter): how far each foot goes back, the head forward
 * of the hips, sinking (+) or rising (−) through the shot, hands pushed out (+), how far
 * the hands carry on after contact, and how high the hands are at the top of the backlift
 * compared with where they meet the ball (+ a high backlift: they come down into it; − a low
 * one: they rise into a ball met at chest height).
 */
export function bfdScript(v: Partial<{ backStep: number; frontBack: number; headFwd: number; sink: number; handsFwd: number; follow: number; backlift: number; sideLean: number }> = {}): ScriptedShot {
  const b = v.backStep ?? 0.2;
  const fb = v.frontBack ?? 0.27;
  const sink = v.sink ?? 0;
  // The textbook shot's own numbers exactly when no option is given (population seeds depend on it).
  const textbook = v.backStep === undefined && v.frontBack === undefined;
  const hipF = textbook ? 0.74 : 0.95 - ((b + fb) / 2) * 0.894;
  const frontMid = textbook ? 1.0 : 1.15 - fb * 0.556;
  const frontEnd = textbook ? 0.88 : 1.15 - fb;
  const backMid = textbook ? 0.62 : 0.75 - b * 0.65;
  const backEnd = textbook ? 0.55 : 0.75 - b;
  const follow = v.follow ?? 0;
  // Where the ball is met: moves back with the body, out in front with the hands, lower with sinking.
  const contactF = textbook ? 1.05 : 1.05 - (0.74 - hipF) + (v.handsFwd ?? 0);
  const contactU = 0.9 - sink;
  // The generator puts the hands where the bat's sweet spot meets the ball (bat nearly
  // upright: 0.6 m above it). With options, the frames after contact keep them there (a dead
  // bat, plus any push-through) and the backlift top sits just behind and below. The textbook
  // shot keeps its original numbers, which the front-foot population depends on.
  const handF = textbook ? 0.98 : contactF + 0.07;
  const handU = textbook ? 1.1 : contactU + 0.6;
  return {
    frontAnkle: [
      [0, [1.15, 0.08, 0]],
      [0.5, [1.15, 0.08, 0]],
      [0.7, [frontMid, 0.12, 0.02]],
      [0.8, [frontEnd, 0.08, 0.03]],
      [2, [frontEnd, 0.08, 0.03]],
    ],
    backAnkle: [
      [0, [0.75, 0.08, 0]],
      [0.46, [0.73, 0.08, 0.01]],
      [0.6, [backMid, 0.12, 0.05]],
      [0.7, [backEnd, 0.08, 0.08]],
      [2, [backEnd, 0.08, 0.08]],
    ],
    hipC: [
      [0, [0.95, 0.88, 0.02]],
      [0.5, [0.95, 0.88, 0.02]],
      [0.8, [hipF, 0.93 - sink, 0.05]],
      [2, [hipF, 0.93 - sink, 0.05]],
    ],
    lean: [
      [0, 8],
      [0.5, 8],
      [0.85, 8],
      [2, 7],
    ],
    // Variants stand up at the ball (the textbook keeps its original 10–12° toward the off side).
    sideLean: textbook
      ? [
          [0, 12],
          [2, 10],
        ]
      : [
          [0, 12],
          [0.5, 12],
          [0.85, v.sideLean ?? 4],
          [2, v.sideLean ?? 4],
        ],
    shoulderYaw: [
      [0, 0],
      [0.9, 12],
      [2, 10],
    ],
    hipYaw: [
      [0, 0],
      [0.9, 8],
      [2, 8],
    ],
    headFwd: [
      [0, 0],
      [0.85, v.headFwd ?? 0.06],
      [2, v.headFwd === undefined ? 0.05 : v.headFwd - 0.01],
    ],
    hands: [
      [0, setupHands],
      [0.5, setupHands],
      // The backlift's top moves back with the body, so the hands come down to the ball, not forward to it.
      [0.7, [textbook ? 1.0 : handF - 0.03, textbook ? 1.22 : handU + (v.backlift ?? -0.15), 0.2]],
      [0.9, [handF, handU, 0.12]],
      [1.05, [textbook ? 1.0 : handF + 0.02 + follow, handU + follow * 0.4, 0.12]],
      [2, [textbook ? 1.0 : handF + 0.02 + follow, textbook ? 1.11 : handU + 0.01 + follow * 0.4, 0.12]],
    ],
    batDir: [
      [0, setupBat],
      [0.5, setupBat],
      [0.7, [-0.5, 0.84, 0.2]],
      [0.9, [-0.12, -0.99, 0]],
      [1.05, [-0.1, -0.99, 0]],
      [2, [-0.1, -0.99, 0]],
    ],
    ball: { releaseT: 0.3, speed: 30, bounceF: 7.6, contactF, contactU, lateral: 0.05, exit: [1.6, -1.2, 0.2], visible: true },
  };
}

/** Square cut: back foot back and across, horizontal bat swung across at chest height to a short, wide ball. */
export function cutScript(): ScriptedShot {
  return {
    frontAnkle: [
      [0, [1.15, 0.08, 0]],
      [0.5, [1.15, 0.08, 0]],
      [0.7, [1.08, 0.1, 0.12]],
      [0.8, [1.05, 0.08, 0.16]],
      [2, [1.05, 0.08, 0.16]],
    ],
    backAnkle: [
      [0, [0.75, 0.08, 0]],
      [0.46, [0.73, 0.08, 0.02]],
      [0.6, [0.6, 0.12, 0.2]],
      [0.7, [0.52, 0.08, 0.34]],
      [2, [0.52, 0.08, 0.34]],
    ],
    hipC: [
      [0, [0.95, 0.88, 0.02]],
      [0.5, [0.95, 0.88, 0.02]],
      [0.76, [0.8, 0.9, 0.24]],
      [2, [0.8, 0.9, 0.24]],
    ],
    lean: [
      [0, 8],
      [0.5, 8],
      [0.85, 6],
      [2, 4],
    ],
    sideLean: [
      [0, 12],
      [0.85, 22],
      [2, 18],
    ],
    shoulderYaw: [
      [0, 0],
      [0.6, 0],
      [0.9, 35],
      [1.05, 55],
      [2, 50],
    ],
    hipYaw: [
      [0, 0],
      [0.9, 20],
      [1.05, 30],
      [2, 30],
    ],
    headFwd: [
      [0, 0],
      [2, 0],
    ],
    hands: [
      [0, setupHands],
      [0.5, setupHands],
      [0.72, [0.92, 1.45, 0.32]],
      [0.86, [0.95, 1.2, 0.62]],
      [0.92, [0.9, 1.12, 0.72]],
      [1.02, [0.72, 1.18, 0.82]],
      [1.15, [0.6, 1.3, 0.7]],
      [2, [0.6, 1.3, 0.68]],
    ],
    batDir: [
      [0, setupBat],
      [0.5, setupBat],
      [0.72, [-0.4, 0.88, 0.25]],
      [0.86, [0.2, -0.3, 0.93]],
      [0.92, [-0.25, -0.25, 0.94]],
      [1.02, [-0.7, 0.0, 0.7]],
      [1.15, [-0.6, 0.6, 0.5]],
      [2, [-0.6, 0.6, 0.5]],
    ],
    ball: { releaseT: 0.3, speed: 31, bounceF: 8.8, contactF: 0.98, contactU: 1.0, lateral: 0.8, exit: [-3, 0.3, 19], visible: true },
  };
}

export function halfDriveScript(): ScriptedShot {
  const base = ffdScript({ stride: 0.62 });
  const contactF = 1.15 + 0.62 + 0.04;
  return {
    ...base,
    hands: [
      [0, setupHands],
      [0.5, setupHands],
      [0.7, [1.04, 1.24, 0.2]],
      [0.92, [contactF + 0.14, 0.9, 0.1]],
      [1.02, [contactF + 0.42, 1.06, 0.06]],
      [1.15, [contactF + 0.48, 1.18, 0.04]],
      [2, [contactF + 0.46, 1.18, 0.04]],
    ],
    batDir: [
      [0, setupBat],
      [0.5, setupBat],
      [0.7, [-0.5, 0.84, 0.2]],
      [0.92, [-0.22, -0.97, 0]],
      [1.02, [0.25, -0.95, 0]],
      [1.15, [0.55, -0.6, 0]],
      [2, [0.55, -0.6, 0]],
    ],
    ball: { releaseT: 0.3, speed: 30, bounceF: 4.2, contactF, contactU: 0.33, lateral: 0.05, exit: [7, 0.2, 0.5], visible: true },
  };
}

// ---------- Fixture definitions ----------

/** The front-foot defence with the head left behind the line: one thing to fix. */
const ATTEMPT = ffdScript({ headFwd: -0.08 });

/** The same shot as a recording nobody could read: tiny, dark, shaking, and the batter lost in most frames. */
export const tooSmallAndShaky = (obs: CaptureObservation): CaptureObservation => ({
  ...obs,
  media: { ...obs.media, width: 426, height: 240 },
  quality: { ...obs.quality, frames: obs.quality.frames.map((f) => ({ ...f, sharpness: 0.006, backgroundMotion: 0.11, brightness: 0.14 })) },
  body: obs.body.map((fr, i) => (i % 5 < 3 ? fr.map(() => null) : fr)),
});

export interface FixtureSpec {
  key: string;
  title: string;
  expectation: string;
  options: GenerateOptions;
  /** Post-process the generated observation (e.g. degrade the capture). */
  mutate?: (obs: CaptureObservation) => CaptureObservation;
}

const common = { statureM: H, durationS: 2, fps: 120 } as const;

/**
 * The engine's own test cases, scripted as its benchmark is (`ffdScript` above). Never shown to anyone: the samples a
 * visitor opens play a person's own movement (src/lib/demo.ts).
 */
export const FIXTURE_SPECS: FixtureSpec[] = [
  {
    key: "valid_ffd",
    title: "Valid front-foot defence",
    expectation: "Accepted, with one thing to fix.",
    options: { ...common, id: "fx_valid_ffd", label: "Valid front-foot defence", seed: 11, handedness: "right", script: ATTEMPT },
  },
  {
    key: "pull",
    title: "Pull shot submitted as front-foot defence",
    expectation: "Named as a pull, and never graded as a defence.",
    options: { ...common, id: "fx_pull", label: "Pull shot", seed: 22, handedness: "right", script: pullScript() },
  },
  {
    key: "drive",
    title: "Front-foot drive",
    expectation: "Named as a drive, and never graded as a defence.",
    options: { ...common, id: "fx_drive", label: "Front-foot drive", seed: 33, handedness: "right", script: driveScript() },
  },
  {
    key: "occluded",
    title: "A half drive, hidden at the ball",
    expectation: "No answer, and what to change when filming again.",
    options: {
      ...common,
      id: "fx_occluded",
      label: "Half drive, hidden at the ball",
      seed: 44,
      handedness: "right",
      script: halfDriveScript(),
      maxPeople: 2,
      occlusion: { fromT: 0.82, toT: 1.02, joints: ["left_knee", "left_ankle", "left_heel", "left_foot", "right_knee", "right_ankle"], dropBat: true, dropBall: true },
    },
  },
  {
    key: "photo",
    title: "Photo-only upload",
    expectation: "The position only: nothing about timing, the ball or which shot it was.",
    options: { ...common, id: "fx_photo", label: "Photo of a forward defence", seed: 55, handedness: "right", script: ATTEMPT, photoAtContact: true, withBall: false, withBat: false },
  },
  {
    key: "no_ball",
    title: "Ball not visible",
    expectation: "Accepted from the body, hands and bat. Nothing about the ball is claimed.",
    options: { ...common, id: "fx_no_ball", label: "Defence, ball out of frame", seed: 66, handedness: "right", script: ATTEMPT, withBall: false },
  },
  {
    key: "no_bat",
    title: "Bat not visible",
    expectation: "Accepted from the body and hands. Nothing about the bat is claimed.",
    options: { ...common, id: "fx_no_bat", label: "Defence, bat not tracked", seed: 77, handedness: "right", script: ATTEMPT, withBat: false },
  },
  {
    key: "left_handed",
    title: "Left-handed batter",
    expectation: "Accepted, with the same measures as a right-hander, each on their own side.",
    options: { ...common, id: "fx_left_handed", label: "Left-handed defence", seed: 11, handedness: "left", script: ATTEMPT },
  },
  {
    key: "low_fps",
    title: "Low frame rate (30 fps)",
    expectation: "Accepted, but nothing about timing is claimed.",
    options: { ...common, fps: 30, id: "fx_low_fps", label: "Defence at 30 fps", seed: 99, handedness: "right", script: ATTEMPT, marks: { bounce: true } },
  },
  {
    key: "capture_failed",
    title: "Unusable capture (low resolution, shaky, batter cut off)",
    expectation: "No answer, only what to put right.",
    options: { ...common, fps: 30, id: "fx_capture_failed", label: "Shaky low-resolution clip", seed: 88, handedness: "right", script: ATTEMPT },
    mutate: tooSmallAndShaky,
  },
  {
    key: "front_on_ffd",
    title: "Front-on defence (filmed from behind the bowler)",
    expectation: "Never called another shot. What can't be seen from this end isn't graded.",
    options: { ...common, id: "fx_front_on_ffd", label: "Front-on defence", seed: 13, handedness: "right", script: ATTEMPT, view: "front_on" },
  },
  {
    key: "front_on_pull",
    title: "Front-on pull shot",
    expectation: "Never graded as a defence.",
    options: { ...common, id: "fx_front_on_pull", label: "Front-on pull shot", seed: 23, handedness: "right", script: pullScript(), view: "front_on" },
  },
  {
    key: "front_on_drive",
    title: "Front-on drive",
    expectation: "Never graded as a defence.",
    options: { ...common, id: "fx_front_on_drive", label: "Front-on drive", seed: 34, handedness: "right", script: driveScript(), view: "front_on" },
  },
  {
    key: "session3d",
    title: "3D Session preview (two calibrated phones)",
    expectation: "Accepted, with how near each joint is measured. The app doesn't offer this yet.",
    options: { ...common, id: "fx_session3d", label: "3D Session defence", seed: 12, handedness: "right", script: ATTEMPT, tier: "session3d", include3d: true },
  },
];

/** Six-to-ten varied valid deliveries for the personal-baseline test case. */
export function baselineSeries(count = 8): CaptureObservation[] {
  return Array.from({ length: count }, (_, k) => {
    const wobble = (a: number, b: number) => a + ((((k * 7919) % 13) / 12) * 2 - 1) * b;
    return generate({
      ...common,
      id: `fx_baseline_${k + 1}`,
      label: `Baseline delivery ${k + 1}`,
      seed: 100 + k,
      handedness: "right",
      script: ffdScript({ stride: wobble(0.66, 0.04), headFwd: wobble(0.13, 0.04), lean: wobble(24, 3) }),
    });
  });
}

const cache = new Map<string, CaptureObservation>();
export function fixture(key: string): CaptureObservation {
  const hit = cache.get(key);
  if (hit) return hit;
  const spec = FIXTURE_SPECS.find((f) => f.key === key);
  if (!spec) throw new Error(`Unknown fixture ${key}`);
  const raw = generate(spec.options);
  const obs = spec.mutate ? spec.mutate(raw) : raw;
  cache.set(key, obs);
  return obs;
}
