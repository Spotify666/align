// The right way, to stand beside a batter's own picture ("Try this"): the front- and the back-foot
// defence as Aline's generator plays them, for a batter of either hand (played for that hand, never
// mirrored). A drawing, not a real player, and the pages say so. Every check Aline grades is in its
// range on it: tests/textbook.test.ts holds it to that, so a picture can never show someone a fault
// as the thing to copy. Read by no part of the analysis.

import { analyze } from "@/engine/analyze";
import { bfdScript, ffdScript } from "@/engine/fixtures";
import { generate, type ShotScript } from "@/engine/fixtures/generate";
import type { AnalysisPayload, CaptureObservation, TargetShot } from "@/engine/types";
import { batterTrack, type BatterTrack } from "./batter-track";

export interface DrawnShot {
  obs: CaptureObservation;
  payload: AnalysisPayload;
  track: BatterTrack;
}

type V3 = [number, number, number];
/** The bat's lean over the ball when they meet (degrees), and how much sooner the body is still (seconds). */
const LEAN = 20;
const SETTLED = 0.02;

/**
 * The demonstration front-foot defence, its bat leaning over the ball as in measured defences
 * (Stretch et al., 1998), the shoulders carrying the head over the front foot rather than the neck
 * reaching for it, and the body still a little sooner.
 */
function frontFoot(): ShotScript {
  const s = ffdScript({ hold: true, lean: 36, headFwd: -0.02 });
  const ball = s.ball!;
  const lean = (LEAN * Math.PI) / 180;
  const along: V3 = [-Math.sin(lean), -Math.cos(lean), 0];
  // The hands stand where the middle of the blade meets the ball.
  const reach = 0.527;
  const met: V3 = [ball.contactF - along[0] * reach, ball.contactU - along[1] * reach + 0.04, 0.1];
  const after: V3 = [met[0] - 0.02, met[1] + 0.02, met[2]];
  return {
    ...s,
    ball: { ...ball, releaseT: ball.releaseT + SETTLED },
    hands: [...s.hands.slice(0, 3), [0.92 + SETTLED, met], [1.05 + SETTLED, after], [2, after]],
    batDir: [...s.batDir.slice(0, 3), [0.92 + SETTLED, along], [2, along]],
  };
}

const SCRIPT: Record<TargetShot, () => ShotScript> = { front_foot_defence: frontFoot, back_foot_defence: () => bfdScript({ backStep: 0.22, frontBack: 0.3 }) };
const made = new Map<string, DrawnShot>();

/** Filmed side-on by the generator, which also gives every joint's true depth: so it can be drawn from wherever a batter was filmed. */
export function textbookShot(shot: TargetShot, hand: "right" | "left"): DrawnShot {
  const key = `${shot} ${hand}`;
  let hit = made.get(key);
  if (!hit) {
    const obs: CaptureObservation = {
      ...generate({ statureM: 1.75, durationS: 2, fps: 60, seed: 5, noise: 0, id: `textbook ${key}`, label: "Textbook", handedness: hand, include3d: true, script: SCRIPT[shot]() }),
      target: shot,
    };
    hit = { obs, payload: analyze(obs, { analysisId: obs.id, createdAt: "2026-01-01T00:00:00.000Z" }), track: batterTrack(obs) };
    made.set(key, hit);
  }
  return hit;
}
