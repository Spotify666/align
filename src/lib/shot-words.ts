// A saved shot in a few words, the same on every list: its name, and the one thing worth
// knowing about it (what to fix, or the answer when nothing needs fixing).

import { plainSummary, readingLevel } from "@/engine/summary";
import type { TargetShot } from "@/engine/types";
import { plainWords } from "./display-text";
import type { LocalProfile, StoredAnalysis } from "./store";
import { deniedBy, playedWords } from "./test-shots";

export const SHOT_NAME: Record<TargetShot, string> = { front_foot_defence: "Front-foot defence", back_foot_defence: "Back-foot defence" };
export const shotOf = (a: Pick<StoredAnalysis, "payload">): TargetShot => a.payload.requested_shot ?? "front_foot_defence";

/**
 * The day a shot goes by, wherever it is shown: the day it was filmed, as in the report's own heading.
 * An older clip checked today is still that day's shot. The day it was checked stands in only where
 * nothing says when it was filmed (a sample).
 */
export const shotDay = (checked: string, filmed?: string): string => new Date(filmed ?? checked).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

type Side = LocalProfile["handedness"];
/**
 * Whether a report calls the batter left-handed. The analysis goes by what the clip shows (side-on,
 * the front foot is the one nearer the bowler), which keeps front and back right even where the
 * tracker has a batter's left and right the wrong way round. The word would then be wrong, so it is
 * never said to someone who told Aline the opposite. `said`: their own answer; null when it isn't
 * theirs to give (a sample, a player's shot read by their coach).
 */
export const calledLeft = (read: Side, said: Side | null): boolean => read === "left" && said !== "right";

/** The name the batter gave it, if they gave one: a shot starts out named after the defence it was checked as. */
export const ownTitle = (a: Pick<StoredAnalysis, "title">): string | null => (!a.title || Object.values(SHOT_NAME).includes(a.title) ? null : a.title);

/** In a list, never the numbers: they are in the report, a tap away. */
const summaryOf = (a: StoredAnalysis, profile: LocalProfile) => {
  const level = readingLevel(profile.ageBand, a.session?.level ?? profile.level);
  return plainSummary(a.payload, { level: level === "detailed" ? "plain" : level, mediaKind: a.payload.mode === "posture_screen" ? "photo" : "video", unchosen: a.session?.intended === null });
};

/** What to fix, or the answer when there is nothing to fix. */
export function shotWords(a: StoredAnalysis, profile: LocalProfile): string {
  // Advice for a shot they say they didn't play would be no use to them.
  if (deniedBy(a)) return `You said it was ${playedWords(a.played!)}.`;
  const sum = summaryOf(a, profile);
  const fix = sum.lines.find((l) => l.kind === "fix")?.text;
  if (fix) return plainWords(fix);
  // Not confirmed: why, rather than the headline again.
  const why = a.payload.analysis_status === "valid" ? null : sum.lines.find((l) => l.kind === "info")?.text;
  return plainWords(why ?? sum.verdict);
}
