import { named, type AnswerLine } from "@/lib/answer-words";
import { Camera } from "../icons";

export type { AnswerLine } from "@/lib/answer-words";

const TONE = { Good: "text-ok", Fix: "text-brand", Remember: "text-fg-muted", Next: "text-fg-muted" } as const;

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
          <li key={l.text} className="grid grid-cols-[5.75rem_1fr] gap-x-3 big:grid-cols-1">
            <span className={`text-base font-semibold ${TONE[l.word]}`}>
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
