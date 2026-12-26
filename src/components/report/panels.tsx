"use client";

import { SHOT_DISPLAY } from "@/engine/classify";
import { THRESHOLDS } from "@/engine/registry";
import type { AnalysisResult } from "@/engine/result";
import type { AnalysisPayload, QualityCheck, ShotClass } from "@/engine/types";
import { Check, Cross, Info, Question } from "../icons";

/** The classifier's scores for each shot, for the reader who wants to see them. */
export function ShotScores({ probs }: { probs: Record<ShotClass, number> }) {
  const rows = (Object.entries(probs) as Array<[ShotClass, number]>).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return (
    <div>
      <ul className="space-y-2" aria-label="How well each shot fits">
        {rows.map(([k, v]) => (
          <li key={k} className="grid grid-cols-[minmax(0,10rem)_1fr_3rem] items-center gap-3 text-sm">
            <span>{SHOT_DISPLAY[k]}</span>
            <span className="h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
              <span className="block h-full rounded-full bg-fg-muted" style={{ width: `${Math.max(1, v * 100)}%` }} />
            </span>
            <span className="num text-right text-fg-muted">{Math.round(v * 100)}%</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-fg-subtle">
        How well each shot fits the movement. An early figure, not yet checked against enough real clips. A shot is accepted from{" "}
        {Math.round(THRESHOLDS["ffd.accept.min_probability"].value * 100)}% with the body, bat and ball all seen.
      </p>
    </div>
  );
}

// What a screen reader hears for each check (the stored status is an internal word).
const CHECK_SPOKEN: Record<QualityCheck["status"], string> = { pass: "passed", warn: "a note", fail: "failed", not_applicable: "not checked" };

/** The checks made on a recording: what was looked at, what was found (`values`: the reading itself), and what would fix it. */
export function CaptureChecklist({ checks, values = true }: { checks: QualityCheck[]; values?: boolean }) {
  return (
    <ul className="divide-y divide-line" aria-label="Checks on the recording">
      {checks.map((c) => {
        const Icon = c.status === "pass" ? Check : c.status === "fail" ? Cross : c.status === "warn" ? Question : Info;
        const tone = c.status === "pass" ? "text-ok" : c.status === "fail" ? "text-bad" : c.status === "warn" ? "text-warn" : "text-fg-subtle";
        return (
          <li key={c.id} id={c.id} className="flex gap-3 py-3">
            <span className={`mt-0.5 ${tone}`} aria-hidden>
              <Icon size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <span className="font-medium">
                  {c.label} <span className="sr-only">: {CHECK_SPOKEN[c.status]}</span>
                </span>
                {values && <span className="num text-sm text-fg-muted">{c.value}</span>}
              </div>
              {c.correction && <p className="mt-0.5 text-sm text-fg-muted">{c.correction}</p>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** What this result can't say, and why. */
export function Limitations({ payload }: { payload: AnalysisPayload }) {
  return (
    <ul className="space-y-2.5 text-fg-muted">
      {payload.limitations.map((l) => (
        <li key={l.id} id={l.id}>
          {l.text}
        </li>
      ))}
    </ul>
  );
}

/** Exactly which versions made this result: the same tracks and versions always give the same one. */
export function Versions({ payload, result }: { payload: AnalysisPayload; result: AnalysisResult }) {
  const v = payload.versions;
  const rows: Array<[string, string]> = [
    ["Engine", v.engine],
    ["Shot", result.versions.category],
    ["Measures", v.metric_version],
    ["Naming", v.classifier],
    ["Timing", result.versions.uncertainty_model],
    ["Ranges", v.registry_hash],
    ["Body tracking", v.pose_model],
    ["Bat and ball", `${v.bat_source.replaceAll("_", " ")}, ${v.ball_source.replaceAll("_", " ")}`],
    ["Tracks", payload.input_hash.slice(0, 16)],
    ["Result", payload.result_hash.slice(0, 16)],
  ];
  return (
    <div>
      <dl className="grid grid-cols-[8rem_1fr] gap-y-1.5 text-sm big:grid-cols-1">
        {rows.map(([k, val]) => (
          <div key={k} className="contents">
            <dt className="text-fg-muted">{k}</dt>
            <dd className="num break-all">{val}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm text-fg-muted">The same recording, read by the same versions, always gives this exact result.</p>
    </div>
  );
}
