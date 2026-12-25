"use client";
// Evidence: what was seen. The clip with the batter tracked on it, the checks it gave, and, a tap
// further, the line drawn, when each part arrived, the ball and each photo. When the shot wasn't
// confirmed, why comes first.

import type { Ref } from "react";
import type { AnalysisResult } from "@/engine/result";
import type { ReportModel } from "@/engine/present";
import type { ReadingLevel } from "@/engine/summary";
import type { AnalysisPayload, CaptureObservation } from "@/engine/types";
import { backFootTitle, BackFootPanel, BackFootTiming, hasBackFootBase } from "./back-foot-panel";
import { Checks, DefinitionChecks } from "./checks";
import { Delivery, deliveryTitle, PhotoSet } from "./delivery";
import { EvidenceViewer, type CompareReference, type EvidenceViewerHandle } from "./evidence-viewer";
import { LinePanel, LineTiming, lineTitle } from "./line-panel";
import { CaptureChecklist } from "./panels";
import { Part } from "./part";

export function EvidenceSection({
  p, obs, result, model, level, viewer, videoUrl, mediaTimes, keyframes, reference, onSeek, onMore,
}: {
  p: AnalysisPayload;
  obs: CaptureObservation;
  result: AnalysisResult;
  model: ReportModel;
  level: ReadingLevel;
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
  const decided = p.observed_shot ? p.features.filter((f) => p.observed_shot!.evidence_ids.includes(f.id)).map((f) => f.reading) : [];
  const trouble = p.capture.checks.filter((c) => c.status === "fail" || c.status === "warn");
  const line = !!p.line;
  const base = hasBackFootBase(p);
  const bounce = p.events.find((e) => e.type === "bounce");

  return (
    <div className="space-y-10">
      {!confirmed && !photo && (
        <>
          {p.back_foot_checks ? (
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
                <CaptureChecklist checks={trouble} />
              </div>
            </section>
          )}
        </>
      )}

      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <EvidenceViewer ref={viewer} obs={obs} payload={p} videoUrl={videoUrl} mediaTimes={mediaTimes} keyframes={keyframes} reference={reference} result={result} />
        <Checks p={p} model={model} level={level} onSeek={onSeek} onMore={onMore} />
      </div>

      {(line || base || p.delivery.available || p.photo_set) && (
        <div className="border-t border-line">
          {line && (
            <Part title="The line" hint={lineTitle(p)}>
              <LinePanel payload={p} onSeek={photo ? undefined : onSeek} />
            </Part>
          )}
          {line && !photo && (
            <Part title="The timing" hint="When your foot, knee and shoulder arrived">
              <LineTiming payload={p} />
            </Part>
          )}
          {base && (
            <Part title="The back-foot position" hint={backFootTitle(p)}>
              <BackFootPanel payload={p} onSeek={onSeek} />
            </Part>
          )}
          {base && !photo && (
            <Part title="The timing" hint="When your feet and head set">
              <BackFootTiming payload={p} />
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
