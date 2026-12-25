// The word in front of each line of an answer: Good, Fix, Remember, Next. One place for the screen,
// the paper, the PDF and a shared picture, so the same line is never named two ways. The sentences
// themselves are the summary's (engine/summary.ts) and stay as they are written.

import type { SummaryKind } from "@/engine/summary";

export interface AnswerLine {
  kind: SummaryKind;
  text: string;
}
/** `word` is null for a line that needs none. */
export interface NamedLine {
  word: "Good" | "Fix" | "Remember" | "Next" | null;
  text: string;
}

const REMEMBER = /^Remember:\s*/;

export function named({ kind, text }: AnswerLine): NamedLine {
  if (kind === "good") return { word: "Good", text };
  if (kind === "fix") return { word: "Fix", text };
  if (kind === "tip") return REMEMBER.test(text) ? { word: "Remember", text: text.replace(REMEMBER, "") } : { word: "Next", text };
  return { word: null, text };
}

/** The whole answer as plain words, to paste into a message. */
export function answerAsText(verdict: string, lines: AnswerLine[], address: string): string {
  return [verdict, ...lines.map(named).map((l) => (l.word ? `${l.word}: ${l.text}` : l.text)), `Checked with Aline: ${address}`].join("\n");
}
