// The first phone's decision when the second phone's result arrives: put the two clips together only
// when they are two different camera positions and what both phones heard, or the batter's movement,
// lines up in both (the same ball: the two-video option's own check, engine/same-ball.ts). Otherwise they stay two separate reports, and the reason is said.
// Never paired silently. Pure, so it is tested on generated movement (`tests/pair.test.ts`).

import { angleFamily } from "@/engine/angles";
import { handsHeight, sameBallTwoVideos, shotTime } from "@/engine/same-ball";
import type { AnalysisPayload, CaptureObservation } from "@/engine/types";
import type { Why } from "./pair";

export type PairOutcome = { together: true; by: "sound" | "movement" } | { together: false; why: Why };

/** Why the two stay two reports, on either phone. */
export const WHY: Record<Why, string> = {
  same_place: "Both clips were filmed from the same place.",
  unknown_place: "Aline couldn't tell where one of the clips was filmed from.",
  no_shot: "One of the clips has no shot moment to line them up by.",
  movement: "Neither the batter's movement nor the sound lines up in the two clips, so they may be different balls.",
  unreadable: "One of the two results couldn't be read.",
};

interface Side {
  payload: AnalysisPayload;
  obs: CaptureObservation;
  /** The clip's sound envelope, where its phone could read it. */
  sound?: Float32Array | null;
}

export function pairOutcome(own: Side, other: Side): PairOutcome {
  const fa = angleFamily(own.payload);
  const fb = angleFamily(other.payload);
  if (!fa || !fb) return { together: false, why: "unknown_place" };
  if (fa === fb) return { together: false, why: "same_place" };
  const sa = shotTime(own.payload, own.obs);
  const sb = shotTime(other.payload, other.obs);
  if (sa === null || sb === null) return { together: false, why: "no_shot" };
  const check = sameBallTwoVideos({ a: own.sound ?? null, b: other.sound ?? null }, { a: handsHeight(own.obs), b: handsHeight(other.obs) }, sa, sb);
  return check.verdict === "same" && check.by ? { together: true, by: check.by } : { together: false, why: "movement" };
}
