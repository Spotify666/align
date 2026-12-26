// The required fixtures (MASTER_BUILD_PROMPT §Required fixtures). All DEMO DATA.

import type { CaptureObservation } from "../types";
import { generate, type GenerateOptions, type ShotScript } from "./generate";

type V3 = [number, number, number];
const H = 1.75;

// ---------- Shot scripts (right-handed, metres, seconds) ----------

const setupHands: V3 = [0.98, 0.92, 0.26];
const setupBat: V3 = [-0.22, -0.97, 0];
/** Where a demonstration's hands, bat and bat's face are through the shot; the arms, and how far out in front they are, come from the hold (generate.ts, `grip`). */
type Held = Pick<ShotScript, "hands" | "batDir" | "batFace" | "grip" | "smooth">;
/** The bat's own way at rest beside the back foot, going back, up, and the face as each hand turns it: to the off side until it comes down, then to the bowler. */
const BAT_AT = { rest: [-0.42, -0.9, 0], back: [-0.97, 0.1, 0.1], up: [-0.26, 0.95, 0.12], tipping: [-0.55, 0.83, 0.12], level: [-0.96, 0.16, 0.12], down: [-0.72, -0.68, 0.05] } satisfies Record<string, V3>;
const TO_OFF: V3 = [0.15, 0, 1];
/** Where the middle of the blade is below the top hand's mark on the handle (m). */
const TO_BLADE = 0.602;

/**
 * A front-foot defence. `hold: true` is the demonstration (the sample report, its siblings, the
 * landing's line figure, "Try this"): both hands hold one bat as a person's can (src/engine/hold.ts), and it moves in the time
 * the owner's own filmed defence takes: the bat up as the front foot sets off, then about a third of a second down to the ball
 * with the hands leading it. Without it, the movement the engine's validation population and metamorphic suite
 * were built on, unchanged: its wrist marks sit on the handle and an arm folds or stretches to
 * meet them (docs/16; changing it would change the benchmark the thresholds were judged against).
 * `batLean`: how far the demonstration's bat leans over the ball when they meet, degrees.
 */
export function ffdScript(v: Partial<{ stride: number; headFwd: number; lean: number; contactAhead: number; hipDrop: number; sideLean: number; settle: number; hold: boolean; batLean: number }> = {}): ShotScript {
  const hold = v.hold ?? false;
  const stride = v.stride ?? 0.66;
  const plantF = 1.15 + stride;
  const contactF = plantF + 0.02 + (v.contactAhead ?? 0);
  const contactU = hold ? 0.3 : 0.36;
  const off = hold ? 0.42 : 0.5; // when the front foot sets off
  // A demonstration stands as batters do: knees soft, chest over the toes, shoulders a little open.
  const [hipU, over, open] = hold ? [0.83, 20, [14, 30, 28]] : [0.88, 12, [0, 12, 10]];
  const held = (): Held => {
    const lean = ((v.batLean ?? 11) * Math.PI) / 180;
    const met: V3 = [-Math.sin(lean), -Math.cos(lean), 0];
    const by = (f: number, u: number, out = 0.24): V3 => [f, u, out];
    const at = by(contactF - met[0] * TO_BLADE, contactU - met[1] * TO_BLADE);
    // How far the hands have come from beside the hips to the ball, in the filmed defence's own time.
    const along = (share: number, up: number): V3 => by(0.98 + (at[0] - 0.98) * share, at[1] + up);
    return {
      grip: "held", smooth: "pchip",
      hands: [
        [0, by(0.93, 0.86, 0.32)], [0.24, by(0.93, 0.86, 0.32)], [0.37, by(0.91, 0.96, 0.3)], [0.5, by(0.93, 1.1, 0.26)],
        [0.62, along(0.3, 0.13)], [0.71, along(0.66, 0.08)], [0.79, along(0.88, 0.04)], [0.88, at],
        // Soft hands: they give a little as the ball arrives, and stay.
        [1.02, by(at[0] - 0.01, at[1] - 0.015 + (v.settle ?? 0))], [2, by(at[0] - 0.01, at[1] - 0.015 + (v.settle ?? 0))],
      ],
      batDir: [
        [0, BAT_AT.rest], [0.24, BAT_AT.rest], [0.37, BAT_AT.back], [0.5, BAT_AT.up], [0.62, BAT_AT.tipping],
        [0.71, BAT_AT.level], [0.79, BAT_AT.down], [0.88, met], [2, met],
      ],
      batFace: [[0, TO_OFF], [0.71, TO_OFF], [0.88, [1, -0.2, 0]], [2, [1, -0.2, 0]]],
    };
  };
  return {
    frontAnkle: [
      [0, [1.15, 0.08, 0]],
      [off, [1.15, 0.08, 0]],
      [hold ? 0.6 : 0.64, [1.15 + stride * 0.55, 0.16, -0.02]],
      [0.78, [plantF, 0.08, -0.03]],
      [2, [plantF, 0.08, -0.03]],
    ],
    backAnkle: [
      [0, [0.75, 0.08, 0]],
      [0.46, [0.72, 0.08, 0.01]],
      [2, [0.72, 0.08, 0.01]],
    ],
    hipC: [
      [0, [0.95, hipU, 0.02]],
      [off, [0.95, hipU, 0.02]],
      // Hips between the feet, the front shoulder over the front foot and the head over the
      // line of the ball, as in professionals' defences (KU CricShot 3D, see alignment.ts).
      [0.78, [1.2 + stride * 0.25, 0.84 - (v.hipDrop ?? 0.06), 0.01]],
      [0.86, [1.215 + stride * 0.28, 0.82 - (v.hipDrop ?? 0.06), 0.015]],
      [2, [1.215 + stride * 0.28, 0.83 - (v.hipDrop ?? 0.06), 0.015]],
    ],
    lean: [
      [0, 8],
      [off, 8],
      [0.84, v.lean ?? 24],
      [2, (v.lean ?? 24) - 2],
    ],
    sideLean: [
      [0, over],
      [off, over],
      [0.84, v.sideLean ?? 4],
      [2, v.sideLean ?? 4],
    ],
    shoulderYaw: [
      [0, open[0]!],
      [0.9, open[1]!],
      [2, open[2]!],
    ],
    hipYaw: [
      [0, 0],
      [0.9, hold ? 16 : 8],
      [2, hold ? 16 : 8],
    ],
    headFwd: [
      [0, 0],
      [off, 0],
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
    ...(hold ? held() : {}),
    ball: { releaseT: 0.3, speed: 30, bounceF: 4.6, contactF, contactU, lateral: hold ? 0.3 : 0.05, exit: [2.2, -1.2, 0.2], visible: true },
  };
}

export function driveScript(): ShotScript {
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

export function pullScript(): ShotScript {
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
 * one: they rise into a ball met at chest height). `hold`: the demonstration, both hands on one bat as a
 * person's can (as in `ffdScript`), the ball met lower, the hands between belt and chest.
 */
export function bfdScript(v: Partial<{ backStep: number; frontBack: number; headFwd: number; sink: number; handsFwd: number; follow: number; backlift: number; sideLean: number; hold: boolean }> = {}): ShotScript {
  const hold = v.hold ?? false;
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
  const contactU = (hold ? 0.6 : 0.9) - sink;
  // The generator puts the hands where the bat's sweet spot meets the ball (bat nearly
  // upright: 0.6 m above it). With options, the frames after contact keep them there (a dead
  // bat, plus any push-through) and the backlift top sits just behind and below. The textbook
  // shot keeps its original numbers, which the front-foot population depends on.
  const handF = textbook ? 0.98 : contactF + 0.07;
  const handU = textbook ? 1.1 : contactU + 0.6;
  const [over, open] = hold ? [20, [14, 26, 25]] : [12, [0, 12, 10]];
  const held = (): Held => {
    const met: V3 = [-0.12, -0.99, 0];
    const by = (f: number, u: number, out = 0.24): V3 => [f, u, out];
    const at = by(contactF - met[0] * TO_BLADE, contactU - met[1] * TO_BLADE);
    const along = (share: number, up: number): V3 => by(hipF + 0.02 + (at[0] - hipF - 0.02) * share, at[1] + up);
    return {
      grip: "held", smooth: "pchip",
      hands: [
        [0, by(0.93, 0.9, 0.32)], [0.24, by(0.93, 0.9, 0.32)], [0.37, by(0.91, 1.0, 0.3)], [0.52, along(0.12, -0.08)],
        [0.64, along(0.25, 0)], [0.74, along(0.55, 0.03)], [0.82, along(0.82, 0.02)], [0.9, at],
        [1.04, by(at[0] - 0.01 + follow, at[1] - 0.01 + follow * 0.4)], [2, by(at[0] - 0.01 + follow, at[1] - 0.01 + follow * 0.4)],
      ],
      batDir: [
        [0, BAT_AT.rest], [0.24, BAT_AT.rest], [0.37, BAT_AT.back], [0.52, BAT_AT.up], [0.64, BAT_AT.tipping],
        [0.74, BAT_AT.level], [0.82, BAT_AT.down], [0.9, met], [2, met],
      ],
      batFace: [[0, TO_OFF], [0.74, TO_OFF], [0.9, [1, -0.1, 0]], [2, [1, -0.1, 0]]],
    };
  };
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
      [0, [0.95, hold ? 0.87 : 0.88, 0.02]],
      [0.5, [0.95, hold ? 0.87 : 0.88, 0.02]],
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
          [0, over],
          [0.5, over],
          [0.85, v.sideLean ?? 4],
          [2, v.sideLean ?? 4],
        ],
    shoulderYaw: [
      [0, open[0]!],
      [0.9, open[1]!],
      [2, open[2]!],
    ],
    hipYaw: [
      [0, 0],
      [0.9, hold ? 14 : 8],
      [2, hold ? 14 : 8],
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
    ...(hold ? held() : {}),
    ball: { releaseT: 0.3, speed: 30, bounceF: 7.6, contactF, contactU, lateral: hold ? 0.3 : 0.05, exit: [1.6, -1.2, 0.2], visible: true },
  };
}

/** Square cut: back foot back and across, horizontal bat swung across at chest height to a short, wide ball. */
export function cutScript(): ShotScript {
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

export function halfDriveScript(): ShotScript {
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

/** The athlete's "current attempt": head arrives slightly behind the front knee. */
/** The sample batter's attempt; a demonstration, so both hands hold one rigid bat (`hold`). */
const ATTEMPT = { headFwd: -0.08, hold: true };

export interface FixtureSpec {
  key: string;
  title: string;
  expectation: string;
  options: GenerateOptions;
  /** Post-process the generated observation (e.g. degrade the capture). */
  mutate?: (obs: CaptureObservation) => CaptureObservation;
}

const common = { statureM: H, durationS: 2, fps: 120 } as const;

export const FIXTURE_SPECS: FixtureSpec[] = [
  {
    key: "valid_ffd",
    title: "Valid front-foot defence",
    expectation: "valid — full report with domains, strengths, priority and drills",
    options: { ...common, id: "fx_valid_ffd", label: "Valid front-foot defence", seed: 11, handedness: "right", script: ffdScript(ATTEMPT) },
  },
  {
    key: "pull",
    title: "Pull shot submitted as front-foot defence",
    expectation: "invalid_for_requested_analysis — pull shot, no technique score",
    options: { ...common, id: "fx_pull", label: "Pull shot", seed: 22, handedness: "right", script: pullScript() },
  },
  {
    key: "drive",
    title: "Front-foot drive with a defence-like body shape",
    expectation: "invalid_for_requested_analysis — drive, no technique score",
    options: { ...common, id: "fx_drive", label: "Front-foot drive", seed: 33, handedness: "right", script: driveScript() },
  },
  {
    key: "occluded",
    title: "Ambiguous, occluded shot",
    expectation: "uncertain_shot — no forced class, recapture guidance",
    options: {
      ...common,
      id: "fx_occluded",
      label: "Occluded ambiguous shot",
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
    expectation: "uncertain_shot (photo_only) — posture screen, no timing/ball/bat claims",
    options: { ...common, id: "fx_photo", label: "Photo of a forward defence", seed: 55, handedness: "right", script: ffdScript(ATTEMPT), photoAtContact: true, withBall: false, withBat: false },
  },
  {
    key: "no_ball",
    title: "Ball not visible",
    expectation: "valid, confirmed from body, hands and bat — ball measures and delivery context not reported",
    options: { ...common, id: "fx_no_ball", label: "Defence, ball out of frame", seed: 66, handedness: "right", script: ffdScript(ATTEMPT), withBall: false },
  },
  {
    key: "no_bat",
    title: "Bat not visible",
    expectation: "valid, confirmed from body and hand movement — no bat-path or bat-angle claim",
    options: { ...common, id: "fx_no_bat", label: "Defence, bat not tracked", seed: 77, handedness: "right", script: ffdScript(ATTEMPT), withBat: false },
  },
  {
    key: "left_handed",
    title: "Left-handed batter",
    expectation: "valid — same measures as the right-handed defence, mirrored semantically",
    options: { ...common, id: "fx_left_handed", label: "Left-handed defence", seed: 11, handedness: "left", script: ffdScript(ATTEMPT) },
  },
  {
    key: "low_fps",
    title: "Low frame rate (30 fps)",
    expectation: "valid with timing measures withheld and a frame-rate limitation",
    options: { ...common, fps: 30, id: "fx_low_fps", label: "Defence at 30 fps", seed: 99, handedness: "right", script: ffdScript(ATTEMPT), marks: { bounce: true } },
  },
  {
    key: "capture_failed",
    title: "Unusable capture (low resolution, shaky, batter cut off)",
    expectation: "capture_failed — corrections listed, nothing classified",
    options: { ...common, fps: 30, id: "fx_capture_failed", label: "Shaky low-resolution clip", seed: 88, handedness: "right", script: ffdScript(ATTEMPT) },
    mutate: (obs) => ({
      ...obs,
      media: { ...obs.media, width: 426, height: 240 },
      quality: { ...obs.quality, frames: obs.quality.frames.map((f) => ({ ...f, sharpness: 0.006, backgroundMotion: 0.11, brightness: 0.14 })) },
      body: obs.body.map((fr, i) => (i % 5 < 3 ? fr.map(() => null) : fr)),
    }),
  },
  {
    key: "front_on_ffd",
    title: "Front-on defence (filmed from behind the bowler)",
    expectation: "valid or uncertain — forward measures are 3D estimates; never a different-shot verdict",
    options: { ...common, id: "fx_front_on_ffd", label: "Front-on defence", seed: 13, handedness: "right", script: ffdScript(ATTEMPT), view: "front_on" },
  },
  {
    key: "front_on_pull",
    title: "Front-on pull shot",
    expectation: "invalid_for_requested_analysis or uncertain — never scored",
    options: { ...common, id: "fx_front_on_pull", label: "Front-on pull shot", seed: 23, handedness: "right", script: pullScript(), view: "front_on" },
  },
  {
    key: "front_on_drive",
    title: "Front-on drive",
    expectation: "invalid_for_requested_analysis or uncertain — never scored",
    options: { ...common, id: "fx_front_on_drive", label: "Front-on drive", seed: 34, handedness: "right", script: driveScript(), view: "front_on" },
  },
  {
    key: "session3d",
    title: "3D Session preview (two calibrated phones)",
    expectation: "valid — depth-dependent measures available (preview, not validated)",
    options: { ...common, id: "fx_session3d", label: "3D Session defence", seed: 12, handedness: "right", script: ffdScript(ATTEMPT), tier: "session3d", include3d: true },
  },
];

/** Six-to-ten varied valid deliveries for the personal-baseline fixture. */
export function baselineSeries(count = 8): CaptureObservation[] {
  return Array.from({ length: count }, (_, k) => {
    const wobble = (a: number, b: number) => a + ((((k * 7919) % 13) / 12) * 2 - 1) * b;
    return generate({
      ...common,
      id: `fx_baseline_${k + 1}`,
      label: `Baseline delivery ${k + 1}`,
      seed: 100 + k,
      handedness: "right",
      script: ffdScript({ stride: wobble(0.66, 0.04), headFwd: wobble(0.13, 0.04), lean: wobble(24, 3), hold: true }),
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
