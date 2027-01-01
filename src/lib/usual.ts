// The batter's own usual: which of their confirmed shots it is made from. One rule for every
// screen that shows it (a report, progress, the profile): the shots they marked for it when there
// are enough of those, else their latest ones.

import { buildBaseline, type Baseline } from "@/engine/baseline";
import { th } from "@/engine/registry";
import type { TargetShot } from "@/engine/types";
import { shotOf } from "./shot-words";
import type { StoredAnalysis } from "./store";
import { deniedBy } from "./test-shots";

/** Confirmed shots of one kind before a usual says anything. */
export const USUAL_NEEDS = th("baseline.min_deliveries");
const AT_MOST = 10;

/** Confirmed, and not said by the batter to have been another shot. */
export const confirmed = (all: readonly StoredAnalysis[], shot: TargetShot) =>
  all.filter((a) => a.payload.analysis_status === "valid" && shotOf(a) === shot && !deniedBy(a)).sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));

/** `shots`: confirmed ones of one kind, newest first. */
export function usualFrom(shots: readonly StoredAnalysis[]): Baseline {
  const marked = shots.filter((a) => a.representative);
  const from = (marked.length >= USUAL_NEEDS ? marked : shots).slice(0, AT_MOST);
  return buildBaseline(from.map((a) => a.payload), { version: 1, createdAt: new Date().toISOString() });
}
