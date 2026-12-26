// Who a report is written and drawn for. The owner, 2026-12-25: "Still in your preview I see too much
// dissection. It should be based on age group so visual feed is appropriate." So the batter's age
// group decides what is drawn on the picture and how much is listed; the result never changes.
//
// Under 13: the batter, with one ring on the one thing to fix and an arrow to where it should go.
// 13 to 18 (and when no age is given): the same, with the line. Adults: the same calm picture, with
// the tracked points, the bat's path and the balance there to switch on, and every number.

import { readingLevel, type AnalysisLevel, type ReadingLevel } from "@/engine/summary";
import type { AgeBand } from "./store";

export type AgeView = "child" | "teen" | "adult";

export const AGE_VIEWS: ReadonlyArray<{ id: AgeView; label: string }> = [
  { id: "child", label: "Under 13" },
  { id: "teen", label: "13 to 18" },
  { id: "adult", label: "Adults" },
];

export const ageView = (age: AgeBand | null): AgeView => (age === "u13" ? "child" : age === "adult" || age === "masters" ? "adult" : "teen");

/** Whose body the batter is drawn with when no report says who it is for: a grown player's, unless the batter said they are younger. */
export const drawnAs = (age: AgeBand | null): AgeView => (age ? ageView(age) : "adult");

/** The words that go with a view: always the plainest for under 13; the level the batter chose decides them for everyone else. */
export const readingFor = (view: AgeView, level: AnalysisLevel | null | undefined): ReadingLevel => readingLevel(view === "child" ? "u13" : view === "adult" ? "adult" : null, level);

/** What a view draws on the picture before anyone switches anything on. */
export interface Shown {
  /** Head, front shoulder, front knee and front foot on one line. */
  line: boolean;
  /** Every point the tracker saw, joined up. */
  points: boolean;
  /** Where the bat and the ball have been. */
  path: boolean;
  /** Where the weight is between the feet. */
  balance: boolean;
}
export const SHOWN: Record<AgeView, Shown> = {
  child: { line: false, points: false, path: false, balance: false },
  teen: { line: true, points: false, path: false, balance: false },
  adult: { line: true, points: false, path: false, balance: false },
};
/** What each view may switch on or off. A child's picture has nothing to set. */
export const SWITCHES: Record<AgeView, ReadonlyArray<keyof Shown>> = {
  child: [],
  teen: ["line", "path"],
  adult: ["line", "points", "path", "balance"],
};
