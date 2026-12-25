"use client";
// Training: the one thing to fix, the one drill to start with, and the way to film the next try.
// The rest of the ladder and the lesson in pictures are a tap further.

import Link from "next/link";
import { fixSentence, type ReadingLevel } from "@/engine/summary";
import type { AnalysisPayload, CaptureObservation, Drill } from "@/engine/types";
import { DRILL_STEP } from "@/lib/report-paper";
import { hasLesson, Lesson } from "../lesson/lesson";
import { Record as RecordIcon } from "../icons";
import { Part } from "./part";

const stepOf = (d: Drill) => d.level ?? 3;

function DrillFacts({ d }: { d: Drill }) {
  const rows = [
    ["How much", d.dosage],
    ["Done when", d.passCondition],
  ] as const;
  return (
    <dl className="mt-4 space-y-2">
      {rows.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[6.5rem_1fr] gap-x-3">
          <dt className="text-fg-muted">{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function TrainingSection({ p, obs, level, recordHref }: { p: AnalysisPayload; obs: CaptureObservation; level: ReadingLevel; recordHref: string }) {
  const plan = p.plan;
  const again = (
    <Link href={recordHref} className="btn btn-primary btn-lg">
      <RecordIcon size={18} /> Film the next one
    </Link>
  );
  const lesson = hasLesson(p) && (
    <Part title="The lesson in pictures" hint="You, beside the textbook">
      <Lesson payload={p} obs={obs} level={level} />
    </Part>
  );
  if (!plan)
    return (
      <div className="space-y-8">
        <p className="max-w-xl text-lg">Nothing is out of its range in this one, so there is nothing to fix. Film another to keep it that way.</p>
        {again}
        {lesson && <div className="border-t border-line">{lesson}</div>}
      </div>
    );

  const m = p.metrics.find((x) => x.id === plan.priority.metricId);
  const fix = m && fixSentence(p, m, level === "detailed" ? "detailed" : "plain");
  const ladder = plan.ladder?.length ? plan.ladder : plan.drills;
  const from = plan.startLevel ?? 1;
  const first = ladder.find((d) => stepOf(d) >= from) ?? ladder[0];
  return (
    <div className="space-y-8">
      <section aria-labelledby="fix-h" className="max-w-2xl space-y-5">
        <div>
          <h3 id="fix-h" className="display text-2xl sm:text-3xl">{fix ?? "Every check is right. Now with more pace."}</h3>
          <p className="mt-2 text-fg-muted">{plan.consequence}</p>
        </div>
        {first && (
          <div className="panel p-5 sm:p-6">
            <p className="text-fg-muted">Start with this: {DRILL_STEP[stepOf(first)].toLowerCase()}</p>
            <h4 className="mt-1 text-xl font-semibold">{first.name}</h4>
            <p className="mt-2">{first.constraint}</p>
            <DrillFacts d={first} />
          </div>
        )}
        {again}
      </section>
      <div className="border-t border-line">
        {ladder.length > 1 && (
          <Part title="Every step to match speed" hint={`${ladder.length} drills, from easiest to live bowling`}>
            <ol className="max-w-2xl space-y-7">
              {ladder.map((d) => (
                <li key={d.id}>
                  <p className="text-sm text-fg-muted">
                    Step {stepOf(d)}: {DRILL_STEP[stepOf(d)].toLowerCase()}
                    {d === first ? ". Start here." : stepOf(d) < from ? ". You're past this one." : ""}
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
        {lesson}
      </div>
    </div>
  );
}
