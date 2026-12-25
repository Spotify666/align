// What a report says on paper: the same few things for the print page and for the PDF file, so the
// two never disagree. Worded from the stored result by the same functions the screen uses, and, as
// on the screen, no more than the reader's age group needs (lib/age-view.ts): a child gets the
// answer and one drill, from 13 the checks in words, an adult every number.

import { plainReading } from "@/engine/plain";
import { fixSentence, friendlyRange, friendlyValue, plainSummary, type ReadingLevel, type SummaryKind } from "@/engine/summary";
import type { AnalysisPayload, Drill, Metric } from "@/engine/types";
import type { AgeView } from "./age-view";

/** The four steps of a drill ladder, easiest first (engine/coaching.ts). */
export const DRILL_STEP: Record<NonNullable<Drill["level"]>, string> = {
  1: "On your own, no ball",
  2: "A still or dropped ball",
  3: "With a partner",
  4: "At speed",
};

/** The word in front of a summary line, as on the screen. */
export const LINE_WORD: Record<SummaryKind, string> = { good: "Good", fix: "Fix", tip: "Next", info: "" };
const REMEMBER = /^Remember:\s*/;

export interface PaperLine {
  word: string;
  text: string;
}
export interface PaperCheck {
  id: string;
  name: string;
  /** What it found, in words. */
  reading: string;
  you: string;
  aim: string;
  /** Out of its range. */
  off: boolean;
}
export interface Paper {
  shot: string;
  day: string;
  angle: string;
  verdict: string;
  lines: PaperLine[];
  /** `why` and `retest` are empty where the reader doesn't need them. */
  plan: { heading: string; fix: string; why: string; first: Drill; rest: Drill[]; retest: string } | null;
  /** What was read, graded or not. */
  checks: PaperCheck[];
  /** Each check with its number and what to aim for; else in words alone. */
  numbers: boolean;
  graded: boolean;
  /** How sure it is and what it can't say. */
  notes: string[];
  version: string;
}

const SHOT: Record<string, string> = { front_foot_defence: "Front-foot defence", back_foot_defence: "Back-foot defence" };
/** The limits worth paper; the rest are in the report's Technical details, and a sample says so at the top. */
const SAID = ["lim_photo", "lim_photo_set", "lim_no_bat", "lim_no_ball", "lim_body_led", "lim_bfd_ranges"];

const check = (m: Metric): PaperCheck => ({
  id: m.id,
  name: m.name,
  reading: m.inRange === null ? "Not marked" : plainReading(m),
  you: friendlyValue(m),
  aim: m.range ? friendlyRange(m) : "",
  off: m.inRange === false,
});

/** `p` is the payload as shown on the screen (`forDisplay`). */
export function reportOnPaper(p: AnalysisPayload, opts: { age: AgeView; level: ReadingLevel; mediaKind: "video" | "photo"; unchosen?: boolean }): Paper {
  const child = opts.age === "child";
  const adult = opts.age === "adult";
  const sum = plainSummary(p, { mediaKind: opts.mediaKind, level: opts.level, unchosen: opts.unchosen });
  const seen = (xs: Metric[]) => xs.filter((m) => m.status !== "not_measured" && m.value !== null).map(check);
  const graded = p.metrics.some((m) => m.inRange !== null);
  const plan = p.plan;
  const ladder = plan ? (plan.ladder?.length ? plan.ladder : plan.drills) : [];
  const first = ladder.find((d) => (d.level ?? 3) >= (plan?.startLevel ?? 1)) ?? ladder[0];
  const main = plan && p.metrics.find((m) => m.id === plan.priority.metricId);
  const sure = adult && p.shot_probabilities && p.analysis_status === "valid" && p.mode === "video" ? Math.max(...Object.values(p.shot_probabilities).filter((x): x is number => typeof x === "number")) : null;
  return {
    shot: SHOT[p.requested_shot] ?? SHOT.front_foot_defence!,
    day: new Date(p.created_at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }),
    angle: sum.angle.short,
    verdict: sum.verdict,
    lines: sum.lines.map((l) => (REMEMBER.test(l.text) ? { word: "Remember", text: l.text.replace(REMEMBER, "") } : { word: LINE_WORD[l.kind], text: l.text })),
    plan:
      plan && first
        ? {
            heading: child ? "Practise this" : "What to work on",
            fix: (main && fixSentence(p, main, opts.level === "detailed" ? "detailed" : "plain")) ?? "Every check is right. Now with more pace.",
            why: adult ? plan.consequence : "",
            first,
            rest: child ? [] : ladder.filter((d) => d !== first && (d.level ?? 3) >= (first.level ?? 3)),
            retest: child ? "" : plan.retest,
          }
        : null,
    checks: child ? [] : seen(graded ? p.metrics : (p.observations ?? p.metrics)),
    numbers: adult ? opts.level !== "simple" : opts.level === "detailed",
    graded,
    notes: [...(sure ? [`${Math.round(sure * 100)}% sure of the shot: an early figure.`] : []), ...(child ? [] : p.limitations.filter((l) => SAID.includes(l.id)).map((l) => l.text)), "Not a medical assessment."],
    version: `Aline ${p.versions.engine}, result ${p.result_hash.slice(0, 12)}`,
  };
}
