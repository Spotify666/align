"use client";
// The report on paper: the answer, the one thing to fix in two pictures (you, and the same moment
// played right) with its drill, the shot at its three moments, and the checks. As on the screen, the
// reader's age group decides how much of it there is (lib/age-view.ts). "Download PDF" makes a file
// on the device, the same on any phone or computer; "Print" uses the browser's own print screen.

import Link from "next/link";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { plainReading } from "@/engine/plain";
import type { AnalysisPayload, CaptureObservation } from "@/engine/types";
import { SHOWN } from "@/lib/age-view";
import { asFilmed, batterTrack } from "@/lib/batter-track";
import { forDisplay } from "@/lib/display-text";
import { reportPdf, type PaperPicture } from "@/lib/pdf";
import { DRILL_STEP, reportOnPaper } from "@/lib/report-paper";
import { saveFile } from "@/lib/share";
import { fixMark } from "@/lib/shot-mark";
import type { StoredAnalysis } from "@/lib/store";
import { batterCrop } from "@/lib/viz";
import { WholeWords } from "../common/whole-words";
import { Chevron, Download } from "../icons";
import { momentsOf, type Moment } from "./moments";
import { ShotStill, TRY_THIS, YouAndRight } from "./shot-picture";
import { DrawnAs, useAgeView } from "./use-age-view";

/** Made from the same stored result as the screen, in the daylight theme, readable in black and white. */
export function PrintReport({ payload: stored, obs, keyframes, title, filmed, backHref, unchosen, session }: { payload: AnalysisPayload; obs: CaptureObservation; keyframes: Record<number, string>; title?: string; filmed?: string; backHref: string; unchosen?: boolean; session?: StoredAnalysis["session"] }) {
  const p = useMemo(() => forDisplay(stored), [stored]);
  const { age, level, who } = useAgeView({ session, sample: !!stored.demo });
  const paper = useMemo(() => reportOnPaper(p, { age, level, mediaKind: obs.media.kind, unchosen, filmed }), [p, age, level, obs.media.kind, unchosen, filmed]);
  const track = useMemo(() => batterTrack(obs), [obs]);
  const mark = useMemo(() => fixMark(p, obs), [p, obs]);
  const fix = p.plan && p.metrics.find((m) => m.id === p.plan!.priority.metricId);
  const photo = p.mode === "posture_screen";
  /** The pair says it all to a child; from 13 the shot's moments are there too. */
  const paired = !!paper.plan && !!mark;
  const moments = useMemo(() => (p.analysis_status === "capture_failed" || (age === "child" && paired) ? [] : momentsOf(p, obs)), [p, obs, age, paired]);
  const shown = useMemo(() => ({ ...SHOWN[age], line: SHOWN[age].line && !!p.line }), [age, p.line]);

  // Each picture as it was drawn, for the PDF.
  const drawn = useRef(new Map<string, string>());
  const keep = useCallback((name: string, jpeg: string) => void drawn.current.set(name, jpeg), []);
  const [state, setState] = useState<"idle" | "making" | "printing" | "failed">("idle");
  const page = useRef<HTMLElement>(null);
  const undrawn = () => !!page.current?.querySelector("canvas:not([data-drawn])");
  /** Pressed as soon as the page shows, the pictures may still be on their way: paper without them would be half a report. */
  const allDrawn = async () => {
    const until = performance.now() + 20000;
    while (undrawn() && performance.now() < until) await new Promise((r) => setTimeout(r, 50));
  };

  // Paper is light: the daylight theme while this page is open (set before the pictures draw).
  useLayoutEffect(() => {
    const root = document.documentElement;
    const was = root.getAttribute("data-theme");
    root.setAttribute("data-theme", "light");
    return () => {
      if (was) root.setAttribute("data-theme", was);
      else root.removeAttribute("data-theme");
    };
  }, []);

  const download = async () => {
    setState("making");
    const pictures = (names: string[], note?: string): PaperPicture[] => names.flatMap((name, i) => (drawn.current.has(name) ? [{ src: drawn.current.get(name)!, name, note: i === names.length - 1 ? note : undefined }] : []));
    try {
      await allDrawn();
      saveFile(await reportPdf(paper, { title, moments: pictures(moments.map((m) => m.name)), pair: paired ? pictures(["You", "Try this"], TRY_THIS) : [], sample: p.demo }));
      setState("idle");
    } catch {
      setState("failed");
    }
  };

  const print = async () => {
    // Asked for at once when it can be: a phone may refuse a print screen that comes long after the tap.
    if (undrawn()) {
      setState("printing");
      await allDrawn();
      setState("idle");
    }
    window.print();
  };

  return (
    <DrawnAs value={who}>
    <main ref={page} id="main" className="print-report mx-auto max-w-3xl bg-bg px-4 py-4 text-fg sm:px-8 sm:py-8">
      <div className="no-print mb-6">
        <Link href={backHref} className="-ml-1 inline-flex min-h-12 items-center gap-1 pr-3 text-fg-muted hover:text-fg">
          <Chevron size={18} className="rotate-180" /> Back to the report
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-primary btn-lg" disabled={state === "making" || state === "printing"} onClick={download}>
            <Download size={18} /> {state === "making" ? "Making it…" : "Download PDF"}
          </button>
          <button type="button" className="btn btn-ghost btn-lg" disabled={state === "making" || state === "printing"} onClick={print}>
            {state === "printing" ? "Getting ready…" : "Print"}
          </button>
        </div>
        {state === "failed" && <p role="alert" className="mt-3 text-sm text-bad">The file couldn&apos;t be made on this device. Try Print, and choose “Save as PDF” there.</p>}
      </div>

      <header className="flex items-baseline justify-between gap-4 border-b border-fg pb-3">
        <p className="display text-lg">Aline</p>
        <p className="min-w-0 text-right text-sm text-fg-muted">
          {[paper.shot, paper.day, title].filter(Boolean).join(", ")}
        </p>
      </header>
      {p.demo && <p className="mt-3 text-sm text-fg-muted">A sample made from generated movement, not a real recording.</p>}

      <section aria-labelledby="p-summary" className="print-keep mt-6">
        <h1 id="p-summary" className="display text-3xl"><WholeWords text={paper.verdict} /></h1>
        <ul className="mt-4 space-y-1.5">
          {paper.lines.map((l) => (
            <li key={l.text} className={l.word ? "grid grid-cols-[6rem_1fr] gap-x-3 big:grid-cols-1" : ""}>
              {l.word && <span className={`font-semibold ${l.word === "Fix" ? "text-brand" : l.word === "Good" ? "text-ok" : "text-fg-muted"}`}>{l.word}</span>}
              <span className={l.word === "Fix" ? "font-semibold" : ""}>{l.text}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-fg-muted">{paper.angle}</p>
      </section>

      {moments.length > 0 && (
        <section aria-labelledby="p-moments" className="mt-8">
          <h2 id="p-moments" className="text-lg font-semibold">{photo ? "Your position" : "The shot"}</h2>
          <div className={`mt-3 grid gap-3 ${moments.length === 1 ? "max-w-xs" : "grid-cols-3 big:grid-cols-1"}`}>
            {moments.map((m) => (
              <PaperMoment key={m.name} moment={m} obs={obs} track={track} src={keyframes[m.frame]} shown={shown} keep={keep}>
                {!photo && <span className="font-semibold">{m.name}</span>}
              </PaperMoment>
            ))}
          </div>
        </section>
      )}

      {paper.plan && (
        <section aria-labelledby="p-plan" className="mt-8">
          <h2 id="p-plan" className="text-lg font-semibold">{paper.plan.heading}</h2>
          <p className="mt-2 font-semibold">{paper.plan.fix}</p>
          {paper.plan.why && <p className="text-fg-muted">{paper.plan.why}</p>}
          {paired && (
            <div className="print-keep mt-3 max-w-md">
              <YouAndRight p={p} obs={obs} track={track} keyframes={keyframes} mark={mark!} age={age} what={fix ? plainReading(fix) : ""} paper={keep} />
              <p className="mt-2 text-sm text-fg-muted">{TRY_THIS}</p>
            </div>
          )}
          <ol className="mt-4 space-y-4">
            {[paper.plan.first, ...paper.plan.rest].map((d, i, all) => (
              <li key={d.id} className="print-keep">
                <p className="font-semibold">{all.length > 1 && (i === 0 ? "Start here: " : "Then: ")}{d.name}</p>
                <p className="text-sm">{DRILL_STEP[d.level ?? 3]}. {d.constraint}</p>
                <p className="text-sm text-fg-muted">
                  {d.dosage}. Done when: {d.passCondition}
                </p>
              </li>
            ))}
          </ol>
          {paper.plan.retest && <p className="mt-4 text-sm text-fg-muted">{paper.plan.retest}</p>}
        </section>
      )}

      {paper.checks.length > 0 && (
        <section aria-labelledby="p-measures" className="mt-8">
          <h2 id="p-measures" className="text-lg font-semibold">{paper.graded ? "Every check" : "What was still seen"}</h2>
          {paper.numbers ? (
            <table className="mt-2 w-full border-collapse text-sm">
              <thead>
                <tr className="text-left text-fg-muted">
                  <th scope="col" className="py-1.5 pr-3 font-normal">Check</th>
                  <th scope="col" className="py-1.5 pr-3 font-normal">You</th>
                  {paper.graded && <th scope="col" className="py-1.5 font-normal">Aim for</th>}
                </tr>
              </thead>
              <tbody>
                {paper.checks.map((c) => (
                  <tr key={c.id} className="print-keep border-t border-line align-top">
                    <th scope="row" className={`py-2 pr-3 text-left ${c.off ? "font-semibold" : "font-normal"}`}>{c.off && "Fix: "}{c.reading === "Not marked" ? c.name : c.reading}</th>
                    <td className="py-2 pr-3">{c.you}</td>
                    {paper.graded && <td className="py-2 text-fg-muted">{c.aim}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <ul className="mt-2 columns-2 gap-8 text-sm big:columns-1">
              {paper.checks.map((c) => (
                <li key={c.id} className={`break-inside-avoid py-1 ${c.off ? "font-semibold" : ""}`}>{c.off && "Fix: "}{c.reading === "Not marked" ? c.name : c.reading}</li>
              ))}
            </ul>
          )}
        </section>
      )}

      <footer className="mt-8 space-y-1 border-t border-line pt-4 text-sm text-fg-muted">
        {paper.notes.map((n) => (
          <p key={n}>{n}</p>
        ))}
        <p className="pt-2 text-xs">{paper.version}</p>
      </footer>
    </main>
    </DrawnAs>
  );
}

/** The batter, large, at one moment of the shot. */
function PaperMoment({ moment: m, obs, track, src, shown, keep, children }: { moment: Moment; obs: CaptureObservation; track: ReturnType<typeof batterTrack>; src?: string; shown: (typeof SHOWN)["teen"]; keep: (name: string, jpeg: string) => void; children: React.ReactNode }) {
  const seen = useCallback(
    (size: { w: number; h: number }) => {
      const view = batterCrop(obs.body[m.frame], obs.media, size.w / size.h);
      return view && { view, camera: asFilmed(track, view, size) };
    },
    [obs, track, m.frame],
  );
  const paper = useCallback((jpeg: string) => keep(m.name, jpeg), [keep, m.name]);
  return (
    <ShotStill obs={obs} track={track} frame={m.frame} src={src} seen={seen} shown={shown} label={m.name} paper={paper}>
      {children}
    </ShotStill>
  );
}
