"use client";
// Technical details, for a coach or anyone who wants to know how the answer was reached: each
// part a closed row, drawn when it is first opened.

import type { BaselineComparison } from "@/engine/baseline";
import type { Report } from "@/engine/report";
import type { AnalysisResult } from "@/engine/result";
import type { AnalysisPayload, CaptureObservation, Metric } from "@/engine/types";
import { GROUP, readName } from "@/lib/measure-words";
import { Measure, MeasureList } from "./measure";
import { CaptureChecklist, Limitations, ShotScores, Versions } from "./panels";
import { Part } from "./part";
import { ResultPanel } from "./result-panel";
import { TrackKey } from "./track";
import { WrittenReport } from "./written-report";

const ORDER: Metric["domain"][] = ["alignment", "footwork", "head_trunk", "bat_contact", "setup", "sequence", "outcome"];

export type TechnicalPart = "sure" | "measures";

export function TechnicalSection({
  p, stored, obs, result, baseline, narrative, said = null, open, onSeek,
}: {
  p: AnalysisPayload;
  stored: AnalysisPayload;
  obs: CaptureObservation;
  result: AnalysisResult;
  baseline?: BaselineComparison[];
  narrative?: Report;
  /** Which way the batter said they bat, when this is their own shot. */
  said?: "right" | "left" | null;
  /** A part to show straight away ("n more checks" opens the measures). */
  open?: TechnicalPart | null;
  onSeek: (frame: number, metricId?: string) => void;
}) {
  const measures = p.metrics.length ? p.metrics : (p.observations ?? []);
  const taken = measures.filter((m) => m.status !== "not_measured" && m.value !== null).length;
  const photo = p.mode === "posture_screen";
  return (
    <div className="border-t border-line">
      <Part title="How sure each part is" hint="The recording, the batter, the shot, the measures" start={open === "sure"}>
        <ResultPanel result={result} payload={p} obs={obs} said={said} />
      </Part>
      {measures.length > 0 && (
        <Part id="measures" title="Every measure" hint={`${taken} of ${measures.length} read from this ${photo ? "photo" : "clip"}`} start={open === "measures"}>
          <div className="space-y-8">
            <TrackKey usual={!!baseline?.length} />
            {ORDER.map((d) => {
              const ms = measures.filter((m) => m.domain === d);
              return (
                ms.length > 0 && (
                  <section key={d}>
                    <h4 className="mb-2 text-fg-muted">{GROUP[d]}</h4>
                    <MeasureList>
                      {ms.map((m) => (
                        <Measure key={m.id} m={m} baseline={baseline?.find((b) => b.metricId === m.id)} onEvidence={photo ? undefined : onSeek} />
                      ))}
                    </MeasureList>
                  </section>
                )
              );
            })}
          </div>
        </Part>
      )}
      {(p.features.length > 0 || p.shot_probabilities) && (
        <Part title="How the shot was named" hint="What Aline read, and how well each shot fits">
          <div className="max-w-2xl space-y-8">
            {p.features.length > 0 && (
              <ul className="divide-y divide-line border-y border-line">
                {p.features.map((f) => (
                  <li key={f.id} id={f.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5">
                    <span>{readName(f.label)}</span>
                    <span className="text-sm text-fg-muted">{f.reading}</span>
                  </li>
                ))}
              </ul>
            )}
            {p.shot_probabilities && <ShotScores probs={p.shot_probabilities} />}
          </div>
        </Part>
      )}
      <Part title="The recording" hint={`${p.capture.checks.filter((c) => c.status === "pass").length} of ${p.capture.checks.filter((c) => c.status !== "not_applicable").length} checks passed`}>
        <div className="max-w-2xl border-y border-line">
          <CaptureChecklist checks={p.capture.checks} />
        </div>
      </Part>
      <Part title="The report in words" hint="For reading out, or sending to a coach">
        <WrittenReport p={p} stored={stored} narrative={narrative} />
      </Part>
      <Part title="Limits and versions" hint="What Aline can't tell you, and the app version">
        <div className="max-w-2xl space-y-8">
          <Limitations payload={p} />
          <Versions payload={p} result={result} />
        </div>
      </Part>
    </div>
  );
}
