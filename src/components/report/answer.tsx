import { Camera } from "../icons";
import type { SummaryKind } from "@/engine/summary";

export interface AnswerLine {
  kind: SummaryKind;
  text: string;
}

const REMEMBER = /^Remember:\s*/;
/** The word in front of a line. The summary's own sentences stay as they are written (engine/summary.ts). */
function named(l: AnswerLine): { word: string | null; text: string; tone: string } {
  if (l.kind === "good") return { word: "Good", text: l.text, tone: "text-ok" };
  if (l.kind === "fix") return { word: "Fix", text: l.text, tone: "text-brand" };
  if (l.kind === "tip") return REMEMBER.test(l.text) ? { word: "Remember", text: l.text.replace(REMEMBER, ""), tone: "text-fg-muted" } : { word: "Next", text: l.text, tone: "text-fg-muted" };
  return { word: null, text: l.text, tone: "" };
}

/**
 * The answer's lines, as a scorecard: a word for what each line is (Good, Fix, Remember, Next) and
 * the sentence beside it. The word is written, never only a colour or a sign, and said once when
 * two lines share it (a screen reader hears it on each). The same lines on the report, both angles
 * together, and the landing page's sample.
 */
export function AnswerLines({ lines, className = "" }: { lines: AnswerLine[]; className?: string }) {
  const rows = lines.map(named);
  return (
    <ul aria-label="Summary" className={`space-y-3 text-lg leading-snug ${className}`}>
      {rows.map((l, i) =>
        l.word ? (
          <li key={l.text} className="grid grid-cols-[5.75rem_1fr] gap-x-3">
            <span className={`text-base font-semibold ${l.tone}`}>
              <span aria-hidden>{rows[i - 1]?.word === l.word ? "" : l.word}</span>
              <span className="sr-only">{l.word}: </span>
            </span>
            <span className={l.word === "Fix" ? "font-semibold" : ""}>{l.text}</span>
          </li>
        ) : (
          <li key={l.text}>{l.text}</li>
        ),
      )}
    </ul>
  );
}

/** Where the camera was, on the right of the answer. */
export function Angle({ label }: { label: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-fg" title="Where the camera was">
      <Camera size={16} aria-hidden /> {label}
    </span>
  );
}
