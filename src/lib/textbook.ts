// The right way, to stand beside a batter's own picture ("Try this"): the front- and the back-foot
// defence as a real batter moves (src/engine/fixtures/examples.ts), for a batter of either hand (played for that
// hand, never mirrored). A drawing, not a recording, and the pages say so. Every check Aline grades is in its
// range on it: tests/textbook.test.ts holds it to that, so a picture can never show someone a fault
// as the thing to copy. Read by no part of the analysis.

import { analyze } from "@/engine/analyze";
import { exampleShot } from "@/engine/fixtures/examples";
import { generate } from "@/engine/fixtures/generate";
import type { AnalysisPayload, CaptureObservation, TargetShot } from "@/engine/types";
import { batterTrack, type BatterTrack } from "./batter-track";

export interface DrawnShot {
  obs: CaptureObservation;
  payload: AnalysisPayload;
  track: BatterTrack;
}

const made = new Map<string, DrawnShot>();

/** Filmed side-on by the generator, which also knows every joint's true depth: so it can be drawn from wherever a batter was filmed. */
export function textbookShot(shot: TargetShot, hand: "right" | "left"): DrawnShot {
  const key = `${shot} ${hand}`;
  let hit = made.get(key);
  if (!hit) {
    const script = exampleShot(shot);
    const obs: CaptureObservation = {
      ...generate({ statureM: 1.75, durationS: 2, fps: 60, seed: 5, noise: 0, id: `textbook ${key}`, label: "Textbook", handedness: hand, include3d: true, script }),
      target: shot,
    };
    hit = { obs, payload: analyze(obs, { analysisId: obs.id, createdAt: "2026-01-01T00:00:00.000Z" }), track: batterTrack(obs, script.played) };
    made.set(key, hit);
  }
  return hit;
}
