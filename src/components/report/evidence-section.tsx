"use client";
// Evidence: what was seen. The clip with the one thing to fix on it, and, from 13 up, the checks it
// gave. For adults, a tap further: the line measured and when each part arrived, the ball, each
// photo. When the shot wasn't confirmed, why comes first.

import type { ReactNode, Ref } from "react";
import type { AnalysisResult } from "@/engine/result";
import type { ReportModel } from "@/engine/present";
import type { ReadingLevel } from "@/engine/summary";
import type { AnalysisPayload, CaptureObservation } from "@/engine/types";
import type { AgeView } from "@/lib/age-view";
import { backFootTitle, BackFootPanel, BackFootTiming, hasBackFootBase } from "./back-foot-panel";
import { Checks, DefinitionChecks } from "./checks";
import { Delivery, deliveryTitle, PhotoSet } from "./delivery";
import { EvidenceViewer, type CompareReference, type EvidenceViewerHandle } from "./evidence-viewer";
import { LinePanel, LineTiming, lineTitle } from "./line-panel";
import { CaptureChecklist } from "./panels";
import { Part } from "./part";

/** A clip Aline couldn't read is watched only as it was filmed: a batter drawn from it would be a guess. */
export const canWatch = (p: AnalysisPayload, videoUrl?: string | null, keyframes?: Record<number, string>) =>
  p.analysis_status !== "capture_failed" || !!videoUrl || (p.mode === "posture_screen" && Object.keys(keyframes ?? {}).length > 0);

export function EvidenceSection({
  p, obs, result, model, level, age, viewer, videoUrl, mediaTimes, keyframes, reference, onSeek, onMore,
}: {
  p: AnalysisPayload;
  obs: CaptureObservation;
  result: AnalysisResult;
  model: ReportModel;
  level: ReadingLevel;
  age: AgeView;
  viewer: Ref<EvidenceViewerHandle>;
  videoUrl?: string | null;
  mediaTimes?: number[] | null;
  keyframes?: Record<number, string>;
  reference?: CompareReference | null;
  onSeek: (frame: number, metricId?: string) => void;
  onMore: () => void;
}) {
  const photo = p.mode === "posture_screen";
  const confirmed = p.analysis_status === "valid";
  const read = p.observed_shot ? p.features.filter((f) => p.observed_shot!.evidence_ids.includes(f.id)).map((f) => f.reading) : [];
  // How far the hands travel and how far they rise are read apart: hands that went on in either way didn't stay.
  const wentOn = read.some((r) => /^hands (lift|carry on) through/.test(r));
  const decided = [...new Set(read)].filter((r) => !(wentOn && r === "hands stay where they met the ball"));
  // What stopped it; an adult also reads what only made it harder. A child's answer already says what to do.
  const trouble = age === "child" ? [] : p.capture.checks.filter((c) => c.status === "fail" || (age === "adult" && c.status === "warn"));
  const watch = canWatch(p, videoUrl, keyframes);
  const line = !!p.line;
  const base = hasBackFootBase(p);
  const bounce = p.events.find((e) => e.type === "bounce");

  return (
    <div className="space-y-10">
      {!confirmed && !photo && (
        <>
          {age === "child" ? null : p.back_foot_checks ? (
            <DefinitionChecks checks={p.back_foot_checks} />
          ) : (
            p.analysis_status === "invalid_for_requested_analysis" &&
            decided.length > 0 && (
              <section aria-labelledby="decided-h">
                <h3 id="decided-h" className="display text-2xl sm:text-3xl">What Aline saw</h3>
                <ul className="mt-3 divide-y divide-line border-y border-line">
                  {decided.map((r) => (
                    <li key={r} className="py-3">{r[0]!.toUpperCase() + r.slice(1)}</li>
                  ))}
                </ul>
              </section>
            )
          )}
          {p.analysis_status !== "invalid_for_requested_analysis" && trouble.length > 0 && (
            <section aria-labelledby="trouble-h">
              <h3 id="trouble-h" className="display text-2xl sm:text-3xl">What got in the way</h3>
              <div className="mt-3 border-y border-line">
                <CaptureChecklist checks={trouble} values={age === "adult"} />
              </div>
            </section>
          )}
        </>
      )}

      <div className={age === "child" || !watch ? "max-w-2xl" : "grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start"}>
        {watch && <EvidenceViewer ref={viewer} obs={obs} payload={p} age={age} videoUrl={videoUrl} mediaTimes={mediaTimes} keyframes={keyframes} reference={reference} result={result} />}
        {age !== "child" && <Checks p={p} model={model} numbers={age === "adult" ? level !== "simple" : level === "detailed"} onSeek={onSeek} onMore={onMore} />}
      </div>

      {age === "adult" && (line || base || p.delivery.available || p.photo_set) && (
        <div className="border-t border-line">
          {line && (
            <Part title="The line" hint={lineTitle(p)}>
              <LinePanel payload={p} onSeek={photo ? undefined : onSeek} />
              {!photo && <Arrived><LineTiming payload={p} /></Arrived>}
            </Part>
          )}
          {base && (
            <Part title="The back-foot position" hint={backFootTitle(p)}>
              <BackFootPanel payload={p} onSeek={onSeek} />
              {!photo && <Arrived><BackFootTiming payload={p} /></Arrived>}
            </Part>
          )}
          {!photo && p.delivery.available && (
            <Part title="The ball" hint={deliveryTitle(p.delivery)}>
              <Delivery d={p.delivery} onSeek={bounce ? () => onSeek(bounce.frame) : undefined} />
            </Part>
          )}
          {p.photo_set && (
            <Part title="Each photo" hint={`${p.photo_set.length} photos, side by side`}>
              <PhotoSet photos={p.photo_set} onSeek={onSeek} />
            </Part>
          )}
        </div>
      )}
    </div>
  );
}

const Arrived = ({ children }: { children: ReactNode }) => (
  <div className="mt-8">
    <h4 className="mb-4 text-lg font-semibold">When each part arrived</h4>
    {children}
  </div>
);
