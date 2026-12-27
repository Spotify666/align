"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { PageLoading } from "@/components/common/page-loading";
import { combineAngles, type AngleMeasure, type CombinedAngles } from "@/engine/angles";
import { plainReading } from "@/engine/plain";
import { friendlyValue, readingLevel, type ReadingLevel } from "@/engine/summary";
import type { AnalysisPayload } from "@/engine/types";
import { getAnalysis, loadProfile, type StoredAnalysis } from "@/lib/store";
import { Chevron } from "../icons";
import { Angle, AnswerLines } from "./answer";
import { Mark } from "./checks";
import { Part } from "./part";
import { WholeWords } from "../common/whole-words";

type State = { kind: "loading" } | { kind: "missing" } | { kind: "ready"; a: StoredAnalysis; b: StoredAnalysis };
const noSubscribe = () => () => {};
const endWord = (c: CombinedAngles) => (c.end?.camera_view === "behind" ? "back" : "front");

/**
 * The same ball from two angles, as one refined result: the answer and at most four plain lines,
 * labelled "Side + front angle"; each check, and which angle read it, a tap further (and in each
 * clip's report, under Comparison). Each clip's own report is unchanged and one tap away.
 */
export function AnglesReport() {
  const q = useSearchParams();
  const ida = q.get("a");
  const idb = q.get("b");
  const [state, setState] = useState<State>({ kind: "loading" });
  const level = useSyncExternalStore(noSubscribe, () => readingLevel(loadProfile().ageBand, loadProfile().level), () => "plain" as ReadingLevel);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [a, b] = ida && idb ? await Promise.all([getAnalysis(ida), getAnalysis(idb)]) : [null, null];
      if (alive) setState(a && b ? { kind: "ready", a, b } : { kind: "missing" });
    })().catch(() => alive && setState({ kind: "missing" }));
    return () => {
      alive = false;
    };
  }, [ida, idb]);

  const c = useMemo(() => (state.kind === "ready" ? combineAngles(state.a.payload, state.b.payload, level, [state.a, state.b].every((x) => x.session?.intended === null)) : null), [state, level]);

  if (state.kind === "loading") return <PageLoading what="Opening both angles of the ball…" />;
  if (state.kind === "missing" || !c)
    return (
      <div className="mx-auto max-w-2xl px-4 py-14 sm:px-6">
        <h1 className="display text-title sm:text-5xl">Both clips aren&apos;t on this device</h1>
        <p className="mt-4 text-lg text-fg-muted">They are shown together only where both were checked.</p>
        <Link href="/sessions" className="btn btn-primary btn-lg mt-8">Your shots</Link>
      </div>
    );

  const idOf = (p: CombinedAngles["side"]) => (p ? (p.analysis_id === state.a.payload.analysis_id ? state.a.id : state.b.id) : null);
  const sideId = idOf(c.side);
  const endId = idOf(c.end);
  const recordHref = c.shot === "back_foot_defence" ? "/check?shot=back" : "/check?shot=front";

  return (
    <div className="mx-auto max-w-5xl px-4 pb-12 pt-2 sm:px-6 sm:pt-6">
      <Link href="/sessions" className="-ml-1 inline-flex min-h-12 items-center gap-1 pr-3 text-fg-muted hover:text-fg">
        <Chevron size={18} className="rotate-180" /> Your shots
      </Link>
      <section aria-labelledby="verdict" className="max-w-3xl pt-4 sm:pt-8">
        <div className="flex items-center justify-between gap-4 text-sm text-fg-muted big:flex-wrap">
          <span>Two angles, one ball</span>
          <Angle label={c.summary.angle.short} />
        </div>
        <h1 id="verdict" className="display mt-3 text-title sm:text-6xl"><WholeWords text={c.summary.verdict} /></h1>
        {c.summary.lines.length > 0 && <AnswerLines lines={c.summary.lines} className="mt-6 max-w-2xl" />}
        <Link href={recordHref} className="btn btn-primary btn-lg mt-8">Film the next one</Link>
      </section>
      <div className="mt-10 border-t border-line">
        <Part title="Each check" hint="And which angle read it">
          <AngleChecks c={c} numbers={level !== "simple"} />
        </Part>
      </div>
      <div className="mt-8 flex flex-wrap gap-3">
        {sideId && <Link href={`/report/${sideId}`} className="btn btn-ghost">The side report</Link>}
        {endId && <Link href={`/report/${endId}`} className="btn btn-ghost">The {endWord(c)} report</Link>}
      </div>
    </div>
  );
}

/** Each check of the two angles together, and which angle read it. Also shown in each clip's report, under Comparison. */
export function AngleChecks({ c, numbers }: { c: CombinedAngles; numbers: boolean }) {
  if (!c.measures.length) return <p className="max-w-xl text-fg-muted">The shot wasn&apos;t confirmed from both angles together, so nothing is combined. Each clip&apos;s own report shows what it saw.</p>;
  return (
    <ul className="max-w-2xl divide-y divide-line border-y border-line" aria-label={`Each check from the side and from the ${endWord(c)}`}>
      {c.measures.map((m) => (
        <Row key={m.key} m={m} numbers={numbers} end={endWord(c)} />
      ))}
    </ul>
  );
}

/** The same ball from the other angle, inside one clip's report (Comparison): the combined answer and each check. */
export function BothAngles({ payload, other, level, href, unchosen }: { unchosen?: boolean; payload: AnalysisPayload; other: { id: string; payload: AnalysisPayload }; level: ReadingLevel; href: string }) {
  const c = useMemo(() => combineAngles(payload, other.payload, level, unchosen), [payload, other, level, unchosen]);
  return (
    <section aria-labelledby="both-h" className="space-y-5">
      <header>
        <h3 id="both-h" className="display text-2xl sm:text-3xl">Both angles of this ball</h3>
        <p className="mt-1 text-lg">{c.summary.verdict}</p>
        <p className="text-fg-muted">{c.summary.angle.long}</p>
      </header>
      <AngleChecks c={c} numbers={level !== "simple"} />
      <Link href={href} className="btn btn-ghost">Open both together</Link>
    </section>
  );
}

function Row({ m, numbers, end }: { m: AngleMeasure; numbers: boolean; end: string }) {
  const read = (label: string, x: AngleMeasure["side"]) => (x ? `${label}: ${numbers ? friendlyValue(x) : x.inRange === true ? "good" : x.inRange === false ? "to fix" : "seen"}` : null);
  const where = [read("Side", m.side), read(end[0]!.toUpperCase() + end.slice(1), m.end)].filter(Boolean).join(". ");
  return (
    <li className="flex items-start gap-3.5 py-3">
      <Mark ok={m.inRange} />
      <span className="min-w-0">
        <span className="block font-medium">{m.inRange === null ? m.metric.name : plainReading(m.metric)}</span>
        <span className="block text-sm text-fg-muted">
          {where}.{m.disagree ? " The two disagree, so it isn't marked." : m.from === "both" ? " Both agree." : ""}
        </span>
      </span>
    </li>
  );
}
