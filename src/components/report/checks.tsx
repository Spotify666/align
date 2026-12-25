"use client";

import { plainReading } from "@/engine/plain";
import type { ReportModel } from "@/engine/present";
import { friendlyRange, friendlyValue, type ReadingLevel } from "@/engine/summary";
import type { AnalysisPayload, Metric } from "@/engine/types";
import { FOCUS_AREAS } from "@/lib/store";
import { Check, Chevron, Cross, Question } from "../icons";

/** The frame a measure was read from, when it names one. */
export const frameOf = (m: Metric) => {
  const f = m.evidenceIds.map((id) => /^frame_(\d+)$/.exec(id)?.[1]).find(Boolean);
  return f !== undefined ? Number(f) : null;
};

/** In its range, to fix, or only seen: a mark with its word for a screen reader. */
export function Mark({ ok }: { ok: boolean | null }) {
  const [box, word] = ok === true ? ["bg-ok/15 text-ok", "In range:"] : ok === false ? ["bg-brand/15 text-brand", "To fix:"] : ["bg-line text-fg-subtle", "Seen, not graded:"];
  return (
    <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${box}`}>
      {ok === true ? <Check size={16} /> : <span aria-hidden className="font-bold leading-none">{ok === false ? "!" : "·"}</span>}
      <span className="sr-only">{word}</span>
    </span>
  );
}

/**
 * The checks this shot got, as a list a child can scan: what was right, what to fix, and how far
 * off. Which ones, and how many, follow the analysis level and focus (`present.ts`). Tapping one
 * shows the frame it was read from.
 */
export function Checks({ p, model, level, onSeek, onMore }: { p: AnalysisPayload; model: ReportModel; level: ReadingLevel; onSeek: (frame: number, metricId?: string) => void; onMore: () => void }) {
  const numbers = level !== "simple";
  const { graded, checks } = model;
  const photo = p.mode === "posture_screen";
  if (!checks.length) return null;
  const unread = p.position_check?.angled ? p.metrics.filter((m) => m.status === "not_measured") : [];
  const notMeasured = model.unmeasuredFocus.map((f) => FOCUS_AREAS.find((a) => a.id === f)?.label.toLowerCase() ?? f);
  return (
    <section aria-labelledby="checks-h">
      <h3 id="checks-h" className="display text-2xl sm:text-3xl">{graded ? "Your checks" : photo ? "What the photo shows" : "What we could still see"}</h3>
      {!graded && <p className="text-fg-muted">Seen, not graded.</p>}
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {checks.map(({ metric: m, because }) => {
          const frame = frameOf(m);
          const name = graded ? plainReading(m) : m.name;
          const detail = numbers ? `${friendlyValue(m)}${m.inRange === false && m.range ? `, aim for ${friendlyRange(m)}` : ""}` : graded && m.name !== name ? m.name : "";
          const row = (
            <>
              <Mark ok={graded ? m.inRange : null} />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{name}</span>
                {(detail || because === "focus") && (
                  <span className="block text-sm text-fg-muted">
                    {because === "focus" && <span className="font-medium text-fg">Your focus{detail ? ". " : ""}</span>}
                    {detail}
                  </span>
                )}
              </span>
            </>
          );
          return (
            <li key={m.id}>
              {frame === null || photo ? (
                <span className="flex min-h-14 items-center gap-3.5 py-3">{row}</span>
              ) : (
                <button type="button" onClick={() => onSeek(frame, m.id)} className="flex min-h-14 w-full items-center gap-3.5 py-3 text-left">
                  {row}
                  <Chevron size={18} className="shrink-0 text-fg-subtle" />
                  <span className="sr-only">Show it in the clip</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {notMeasured.length > 0 && (
        <p className="mt-3 text-sm text-fg-muted">
          Not measured in this {photo ? "photo" : "clip"}: {notMeasured.join(", ")}.
        </p>
      )}
      {unread.length > 0 && <p className="mt-3 text-sm text-fg-muted">Not checked from this angle: {unread.map((m) => m.name.toLowerCase()).join(", ")}. A side-on photo checks them too.</p>}
      {model.more > 0 && (
        <button type="button" onClick={onMore} className="btn btn-ghost mt-4">
          {model.more === 1 ? "1 more check" : `${model.more} more checks`}
        </button>
      )}
    </section>
  );
}

const PARTS: Record<NonNullable<AnalysisPayload["back_foot_checks"]>[number]["id"], string> = {
  no_stride: "No stride forward",
  went_back: "Went back",
  stayed_tall: "Stayed tall",
  dead_bat: "Defensive bat",
};

/** The back-foot defence's definition, checked on the batter: each part met, not met, or not seen. */
export function DefinitionChecks({ checks }: { checks: NonNullable<AnalysisPayload["back_foot_checks"]> }) {
  return (
    <section aria-labelledby="parts-h">
      <h3 id="parts-h" className="display text-2xl sm:text-3xl">The shot, part by part</h3>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {checks.map((c) => {
          const [Icon, tone, word] = c.pass === true ? ([Check, "text-ok", "Met:"] as const) : c.pass === false ? ([Cross, "text-brand", "Not met:"] as const) : ([Question, "text-fg-subtle", "Not seen:"] as const);
          return (
            <li key={c.id} className="flex items-start gap-3.5 py-3">
              <Icon size={22} className={`mt-0.5 shrink-0 ${tone}`} />
              <span>
                <span className="block font-medium">
                  <span className="sr-only">{word} </span>
                  {PARTS[c.id]}
                </span>
                <span className="block text-sm text-fg-muted">{c.reading}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
