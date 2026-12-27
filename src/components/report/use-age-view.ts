"use client";
// Who a report is shown for, on the screen and on paper: chosen on the report itself, else the
// batter's own age; and the words that go with it (lib/age-view.ts). A sample remembers the choice
// for as long as the tab is open.

import { createContext, useSyncExternalStore } from "react";
import type { ReadingLevel } from "@/engine/summary";
import { ageView, AGE_VIEWS, drawnAs, readingFor, type AgeView } from "@/lib/age-view";
import { loadProfile, type StoredAnalysis } from "@/lib/store";

const noSubscribe = () => () => {};
const SAMPLE_VIEW = "aline.sample-view";

function sampleView(): AgeView | null {
  try {
    const v = sessionStorage.getItem(SAMPLE_VIEW);
    return AGE_VIEWS.find((x) => x.id === v)?.id ?? null;
  } catch {
    return null; // storage switched off: the profile's age decides
  }
}
export function keepSampleView(view: AgeView) {
  try {
    sessionStorage.setItem(SAMPLE_VIEW, view);
  } catch {
    // it still changes the page it was chosen on
  }
}

/** Whose body the batter has in every picture of this report: a child sees a child. */
export const DrawnAs = createContext<AgeView>("adult");

/** Pages rendered ahead of time start from "13 to 18", in plain words. `who`: whose body to draw, for `DrawnAs`. */
export function useAgeView({ session, sample, picked = null }: { session?: StoredAnalysis["session"]; sample: boolean; picked?: AgeView | null }): { age: AgeView; level: ReadingLevel; who: AgeView } {
  const chosen = () => session?.view ?? (sample ? sampleView() : null);
  const start = useSyncExternalStore(noSubscribe, () => chosen() ?? ageView(loadProfile().ageBand), () => "teen" as AgeView);
  const body = useSyncExternalStore(noSubscribe, () => chosen() ?? drawnAs(loadProfile().ageBand), () => "adult" as AgeView);
  const age = picked ?? start;
  const level = useSyncExternalStore(noSubscribe, () => readingFor(age, session?.level ?? loadProfile().level), () => "plain" as ReadingLevel);
  return { age, level, who: picked ?? body };
}
