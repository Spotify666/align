"use client";
// Progress: the batter's confirmed shots, measure by measure. What to work on comes first, what is
// going well is one tap away, and how many shots until their own usual is set. One defence at a
// time: the two are measured differently and never share a chart.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PageLoading } from "@/components/common/page-loading";
import type { Baseline } from "@/engine/baseline";
import { friendlyValue, readingLevel } from "@/engine/summary";
import type { TargetShot } from "@/engine/types";
import { SHOT_NAME, shotOf } from "@/lib/shot-words";
import { listAnalyses, loadProfile, type StoredAnalysis } from "@/lib/store";
import { trends, trendShot, type Trend } from "@/lib/trends";
import { confirmed, usualFrom, USUAL_NEEDS } from "@/lib/usual";
import { Fold } from "../common/fold";
import { Pills } from "../common/pills";
import { TrackKey } from "../report/track";
import { TrendChart } from "./trend-chart";

const SHOTS: ReadonlyArray<{ id: TargetShot; label: string }> = [
  { id: "front_foot_defence", label: "Front foot" },
  { id: "back_foot_defence", label: "Back foot" },
];
const report = (id: string) => `/report/${id}`;
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

export function ProgressPage({ example }: { example: { count: number; trends: Trend[] } }) {
  const [all, setAll] = useState<StoredAnalysis[] | null>(null);
  const [demo, setDemo] = useState(false);
  const [picked, setPicked] = useState<TargetShot | null>(null);
  const profile = useMemo(() => loadProfile(), []);
  const numbers = readingLevel(profile.ageBand, profile.level) !== "simple";

  useEffect(() => {
    listAnalyses().then(setAll).catch(() => setAll([]));
  }, []);

  const of = useMemo(() => ({ front_foot_defence: confirmed(all ?? [], "front_foot_defence"), back_foot_defence: confirmed(all ?? [], "back_foot_defence") }), [all]);
  // Until one is picked: the defence with more to show.
  const shot = picked ?? (of.back_foot_defence.length > of.front_foot_defence.length ? "back_foot_defence" : "front_foot_defence");
  const mine = of[shot];
  const usual = useMemo(() => usualFrom(mine), [mine]);
  const lines = useMemo(() => trends([...mine].reverse().map((a) => trendShot(a.id, a.recordedAt, a.payload.metrics)), shot, usual), [mine, shot, usual]);

  if (all === null) return <PageLoading what="Reading your shots from this device…" width="max-w-5xl" />;

  const checked = all.filter((a) => shotOf(a) === shot).length;
  return (
    <div className="mx-auto max-w-5xl px-4 pb-14 pt-6 sm:px-6 sm:pt-10">
      <h1 className="display text-[2.2rem] sm:text-5xl">Progress</h1>

      {demo ? (
        <>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <p className="text-lg text-fg-muted">An example: {example.count} front-foot defences made by Aline, not yours.</p>
            <button type="button" className="btn btn-ghost" onClick={() => setDemo(false)}>Back to yours</button>
          </div>
          <Trends lines={example.trends} numbers={numbers} open={null} />
        </>
      ) : (
        <>
          {all.length > 0 && (
            <div className="mt-5 max-w-sm">
              <Pills label="Which defence?" options={SHOTS} value={shot} onChange={setPicked} />
            </div>
          )}
          {lines.length === 0 ? (
            <div className="mt-6 max-w-xl">
              <p className="text-lg">
                {mine.length === 0
                  ? checked === 0
                    ? "Your shots line up here, so you can see what changes."
                    : `None of your ${checked === 1 ? "one try" : `${checked} tries`} at this has been confirmed yet.`
                  : "One confirmed so far. The next one starts the lines."}
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href={shot === "back_foot_defence" ? "/check?shot=back" : "/check"} className="btn btn-primary btn-lg">Check your shot</Link>
                <button type="button" className="btn btn-ghost btn-lg" onClick={() => setDemo(true)}>See an example</button>
              </div>
            </div>
          ) : (
            <>
              <Usual n={mine.length} usual={usual} shot={shot} />
              <Trends key={shot} lines={lines} numbers={numbers} open={report} />
            </>
          )}
        </>
      )}
    </div>
  );
}

/** How far to the batter's own usual, or that it is set. */
function Usual({ n, usual, shot }: { n: number; usual: Baseline; shot: TargetShot }) {
  const left = USUAL_NEEDS - n;
  const alike = usual.repeatability;
  return (
    <div className="mt-6 max-w-xl">
      <p className="text-lg">
        {left > 0
          ? `${count(n, "shot")} confirmed. ${left === 1 ? "One more sets" : `${left} more set`} your own usual.`
          : `${count(n, "shot")} confirmed. Each new ${SHOT_NAME[shot].toLowerCase()} is set beside your own usual.`}
      </p>
      {left > 0 ? (
        <div className="mt-3 grid h-2 gap-1" style={{ gridTemplateColumns: `repeat(${USUAL_NEEDS}, 1fr)` }} role="progressbar" aria-label="Shots toward your own usual" aria-valuenow={n} aria-valuemin={0} aria-valuemax={USUAL_NEEDS}>
          {Array.from({ length: USUAL_NEEDS }, (_, i) => (
            <span key={i} className={`rounded-full ${i < n ? "bg-fg" : "bg-line-strong"}`} />
          ))}
        </div>
      ) : (
        alike !== null && <p className="mt-1 text-fg-muted">{alike >= 0.75 ? "You play it much the same way each time." : alike >= 0.5 ? "It changes a little from ball to ball." : "It changes a lot from ball to ball."}</p>
      )}
    </div>
  );
}

function Trends({ lines, numbers, open }: { lines: Trend[]; numbers: boolean; open: ((id: string) => string) | null }) {
  const work = lines.filter((t) => t.inRange === false);
  const well = lines.filter((t) => t.inRange !== false);
  const grid = (ts: Trend[]) => (
    <div className="grid gap-x-12 gap-y-8 md:grid-cols-2">
      {ts.map((t) => (
        <TrendChart key={t.id} t={t} numbers={numbers} open={open} />
      ))}
    </div>
  );
  return (
    <>
      <section aria-labelledby="work-h" className="mt-10">
        <h2 id="work-h" className="display text-2xl sm:text-3xl">{work.length ? "To work on" : "All where they should be"}</h2>
        <div className="mb-6 mt-3">
          <TrackKey usual={lines.some((t) => t.usual)} />
        </div>
        {grid(work.length ? work : well)}
      </section>
      <div className="mt-8 border-t border-line">
        {work.length > 0 && well.length > 0 && (
          <Fold as="h2" title="Going well" hint={`${count(well.length, "check")} where ${well.length === 1 ? "it" : "they"} should be`}>
            {grid(well)}
          </Fold>
        )}
        {numbers && (
          <Fold as="h2" title="Every number" hint="Shot by shot, as a list">
            <div className="grid gap-x-12 gap-y-7 md:grid-cols-2">
              {lines.map((t) => (
                <table key={t.id} className="w-full self-start text-sm">
                  <caption className="pb-2 text-left font-semibold">{t.name}</caption>
                  <thead className="sr-only">
                    <tr>
                      <th scope="col">Day</th>
                      <th scope="col">Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...t.points].reverse().map((p) => (
                      <tr key={p.id} className="border-t border-line">
                        <th scope="row" className="py-2 pr-4 text-left font-normal text-fg-muted">{new Date(p.date).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</th>
                        <td className="num py-2 text-right">{friendlyValue(p.metric)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}
            </div>
          </Fold>
        )}
      </div>
    </>
  );
}
