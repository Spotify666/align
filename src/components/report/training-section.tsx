"use client";
// Training: the one thing to fix, in two pictures (you, and the same moment played right), the one
// drill to start with, and the way to film the next try. From 13 up the rest of the drills and the
// other fixes are a tap further; under 13 this is all there is.

import Link from "next/link";
import { useMemo } from "react";
import { plainReading } from "@/engine/plain";
import { fixSentence, type ReadingLevel } from "@/engine/summary";
import type { AnalysisPayload, CaptureObservation, Drill } from "@/engine/types";
import type { AgeView } from "@/lib/age-view";
import { batterTrack } from "@/lib/batter-track";
import { DRILL_STEP } from "@/lib/report-paper";
import { markOf } from "@/lib/shot-mark";
import { Record as RecordIcon } from "../icons";
import { Part } from "./part";
import { TRY_THIS, YouAndRight } from "./shot-picture";

const stepOf = (d: Drill) => d.level ?? 3;

function DrillFacts({ d }: { d: Drill }) {
  const rows = [
    ["How much", d.dosage],
    ["Done when", d.passCondition],
  ] as const;
  return (
    <dl className="mt-4 space-y-2">
      {rows.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[6.5rem_1fr] gap-x-3 big:grid-cols-1">
          <dt className="text-fg-muted">{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function TrainingSection({ p, obs, level, age, keyframes, recordHref }: { p: AnalysisPayload; obs: CaptureObservation; level: ReadingLevel; age: AgeView; keyframes?: Record<number, string>; recordHref: string }) {
  const plan = p.plan;
  const first = plan?.priority.metricId;
  /** Every check out of its range that a picture can show, the first to fix first. */
  const fixes = useMemo(
    () =>
      p.metrics
        .filter((m) => m.inRange === false)
        .sort((a, b) => Number(b.id === first) - Number(a.id === first))
        .flatMap((m) => {
          const mark = markOf(p, obs, m.id);
          return mark ? [{ m, mark }] : [];
        }),
    [p, obs, first],
  );
  const pictures = (x: (typeof fixes)[number]) => <YouAndRight p={p} obs={obs} track={batterTrack(obs)} keyframes={keyframes} mark={x.mark} age={age} what={plainReading(x.m)} />;
  const again = (
    <Link href={recordHref} className="btn btn-primary btn-lg">
      <RecordIcon size={18} /> Film the next one
    </Link>
  );
  if (!plan)
    return (
      <div className="space-y-8">
        <p className="max-w-xl text-lg">Nothing is out of its range in this one, so there is nothing to fix. Film another to keep it that way.</p>
        {again}
      </div>
    );

  const m = p.metrics.find((x) => x.id === first);
  const fix = m && fixSentence(p, m, level === "detailed" ? "detailed" : "plain");
  const top = fixes.find((x) => x.m.id === first);
  const others = fixes.filter((x) => x !== top);
  const ladder = plan.ladder?.length ? plan.ladder : plan.drills;
  const from = plan.startLevel ?? 1;
  const start = ladder.find((d) => stepOf(d) >= from) ?? ladder[0];
  return (
    <div className="space-y-8">
      <div className="grid gap-8 lg:grid-cols-2 lg:items-start">
        <section aria-labelledby="fix-h">
          <h3 id="fix-h" className="display text-2xl sm:text-3xl">{fix ?? "Every check is right. Now with more pace."}</h3>
          {age === "adult" && <p className="mt-2 text-fg-muted">{plan.consequence}</p>}
          {top && (
            <div className="mt-5 max-w-lg">
              {pictures(top)}
              <p className="mt-3 text-sm text-fg-subtle">{TRY_THIS}</p>
            </div>
          )}
        </section>
        <section aria-label="Your drill" className="space-y-6">
          {start && (
            <div className="panel p-5 sm:p-6">
              <p className="text-fg-muted">Start with this: {DRILL_STEP[stepOf(start)].toLowerCase()}</p>
              <h4 className="mt-1 text-xl font-semibold">{start.name}</h4>
              <p className="mt-2">{start.constraint}</p>
              <DrillFacts d={start} />
            </div>
          )}
          {again}
        </section>
      </div>
      {age !== "child" && (ladder.length > 1 || others.length > 0) && (
        <div className="border-t border-line">
          {ladder.length > 1 && (
            <Part title="Every step to match speed" hint={`${ladder.length} drills, from easiest to live bowling`}>
              <ol className="max-w-2xl space-y-7">
                {ladder.map((d) => (
                  <li key={d.id}>
                    <p className="text-sm text-fg-muted">
                      Step {stepOf(d)}: {DRILL_STEP[stepOf(d)].toLowerCase()}
                      {d === start ? ". Start here." : stepOf(d) < from ? ". You're past this one." : ""}
                    </p>
                    <h4 className="mt-0.5 text-lg font-semibold">{d.name}</h4>
                    <p className="mt-1">{d.constraint}</p>
                    <DrillFacts d={d} />
                  </li>
                ))}
              </ol>
              <p className="mt-7 max-w-2xl border-t border-line pt-5 text-fg-muted">{plan.retest}</p>
            </Part>
          )}
          {others.length > 0 && (
            <Part title={others.length === 1 ? "One more to fix, later" : `${others.length} more to fix, later`} hint="In pictures, after this one is right">
              <ol className="grid gap-x-8 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
                {others.map((x) => (
                  <li key={x.m.id}>
                    <h4 className="mb-3 text-lg font-semibold">{plainReading(x.m)}</h4>
                    {pictures(x)}
                  </li>
                ))}
              </ol>
            </Part>
          )}
        </div>
      )}
    </div>
  );
}
