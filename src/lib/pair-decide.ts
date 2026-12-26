// The first phone's decision when the second phone's result arrives: put the two clips
// together only when they are two different camera positions and the batter's movement lines
// up in both (the same ball). Otherwise they stay two separate reports, and the reason is said.
// Never paired silently. Pure, so it is tested on generated movement (`tests/pair.test.ts`).

import { angleFamily } from "@/engine/angles";
import { handsHeight, sameBallTwoVideos, shotTime } from "@/engine/same-ball";
import type { AnalysisPayload, CaptureObservation } from "@/engine/types";
import type { Why } from "./pair";

export type PairOutcome = { together: true; movementR: number } | { together: false; why: Why };

/** Why the two stay two reports, on either phone. */
export const WHY: Record<Why, string> = {
  same_place: "Both clips were filmed from the same place.",
  unknown_place: "Aline couldn't tell where one of the clips was filmed from.",
  no_shot: "One of the clips has no shot moment to line them up by.",
  movement: "The batter's movement doesn't line up in the two clips, so they may be different balls.",
  unreadable: "One of the two results couldn't be read.",
};

export function pairOutcome(own: { payload: AnalysisPayload; obs: CaptureObservation }, other: { payload: AnalysisPayload; obs: CaptureObservation }): PairOutcome {
  const fa = angleFamily(own.payload);
  const fb = angleFamily(other.payload);
  if (!fa || !fb) return { together: false, why: "unknown_place" };
  if (fa === fb) return { together: false, why: "same_place" };
  const sa = shotTime(own.payload, own.obs);
  const sb = shotTime(other.payload, other.obs);
  if (sa === null || sb === null) return { together: false, why: "no_shot" };
  const check = sameBallTwoVideos({ a: null, b: null }, { a: handsHeight(own.obs), b: handsHeight(other.obs) }, sa, sb);
  if (check.verdict === "same" && check.movement) return { together: true, movementR: check.movement.r };
  return { together: false, why: "movement" };
}
