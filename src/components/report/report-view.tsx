"use client";
// A report: the answer first (at most five plain sentences, and where the camera was), one thing
// to do next, and closed rows for anyone who wants more: how many, and what they draw, follow the
// batter's age group (lib/age-view.ts). Only one is open at a time, and nothing in it is drawn
// before it is opened.

import Link from "next/link";
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { BaselineComparison } from "@/engine/baseline";
import type { FocusArea } from "@/engine/category";
import { pointsTo } from "@/engine/identify";
import type { ModelLine } from "@/engine/pose-model";
import { levelFromReading, positionGraded, present } from "@/engine/present";
import type { Report } from "@/engine/report";
import { buildResult } from "@/engine/result";
import { signatureOf } from "@/engine/signature";
import { plainSummary, type AnalysisLevel } from "@/engine/summary";
import type { AnalysisPayload, CaptureObservation, TargetShot } from "@/engine/types";
import { AGE_VIEWS, type AgeView } from "@/lib/age-view";
import { timeEnd, timeStart } from "@/lib/capture/timing";
import { forDisplay } from "@/lib/display-text";
import { calledLeft, SHOT_NAME } from "@/lib/shot-words";
import { loadProfile, type StoredAnalysis } from "@/lib/store";
import { Fold } from "../common/fold";
import { Pills } from "../common/pills";
import { Camera, Chevron, Download } from "../icons";
import { AnswerLines, Angle, type AnswerLine } from "./answer";
import { BothAngles } from "./angles-report";
import { ComparePanel } from "./compare-panel";
import { canWatch, EvidenceSection } from "./evidence-section";
import type { CompareReference, EvidenceViewerHandle } from "./evidence-viewer";
import { ProgressSection } from "./progress-section";
import { ShareResult } from "./share-result";
import { SideBySide } from "./side-by-side";
import { TechnicalSection, type TechnicalPart } from "./technical-section";
import { TrainingSection } from "./training-section";
import { DrawnAs, keepSampleView, useAgeView } from "./use-age-view";
import { WholeWords } from "../common/whole-words";

interface Props {
  payload: AnalysisPayload;
  obs: CaptureObservation;
  videoUrl?: string | null;
  mediaTimes?: number[] | null;
  keyframes?: Record<number, string>;
  baseline?: BaselineComparison[];
  reference?: CompareReference | null;
  narrative?: Report;
  /** Where the report was opened from. */
  back: { href: string; label: string };
  /** Was Aline right? Asked of the batter under their own answer. */
  asked?: ReactNode;
  /** What a coach said about it: the first row, there only when there is something to read. */
  coach?: ReactNode;
  /** The batter's own name and notes for it: the last row. */
  notes?: ReactNode;
  /** Keeping and deleting it, at the end of the page. */
  actions?: ReactNode;
  /** A line under the buttons: what one of them is for. */
  notice?: string | null;
  /** The batter's own shot model, when this shot is set against one: its lines lead the summary when it was applied. */
  modelCheck?: { name: string; applied: boolean; lines: ModelLine[] } | null;
  /** What this shot is set against, and each check against the batter's own model: a row of its own. */
  modelRow?: { hint: string; body: ReactNode } | null;
  /** Where the batter marks the ball and bat on this clip (offered while it is still open). */
  markHref?: string | null;
  /** Optional: add the same ball from the other angle, or see both together once added. */
  angleLink?: { href: string; label: string } | null;
  /** What the batter chose for this analysis (level, focus areas, who it is for); the profile's choice when absent. */
  session?: StoredAnalysis["session"];
  /** Keeps who this report is for. Without it (a sample) the choice lasts as long as the tab. */
  onView?: (view: AgeView) => void;
  /** The same ball from the other angle, when it is on this device: shown together under Comparison. */
  otherAngle?: { id: string; payload: AnalysisPayload } | null;
  /** Which shot this is, in a few words: its name and day. */
  title?: string;
  /** When it was filmed, where that is known. */
  filmed?: string;
  /** The on-device analysis id, for comparing with other shots and sharing this one. */
  analysisId?: string;
  /** Re-run the same tracks as another shot Aline analyses (offered when the shot was named as one). */
  onAnalyseAs?: (target: TargetShot) => Promise<void>;
  /** The batter left the shot to Aline: an unconfirmed result is worded without "is this a …". */
  unchosen?: boolean;
  /** The printed layout of this report (Save as PDF). */
  printHref: string;
  /** The batter's own result, to show to someone as a picture. */
  canShare?: boolean;
  /** The reader is the batter's coach, and this is where they answer the shot. Then nothing about the reader's own shots shows. */
  answerHref?: string;
}

const noSubscribe = () => () => {};

type SectionId = "model" | "evidence" | "training" | "comparison" | "progress" | "technical";

export function ReportView({
  payload: stored, obs, videoUrl, mediaTimes, keyframes, baseline, reference, narrative, back, asked, coach, notes, actions, notice, markHref, angleLink, otherAngle, session, onView, title, filmed, analysisId, onAnalyseAs, unchosen, printHref, canShare, answerHref, modelCheck, modelRow,
}: Props) {
  // The stored result's own sentences, in a reader's words (lib/display-text.ts).
  const p = useMemo(() => forDisplay(stored), [stored]);
  const viewer = useRef<EvidenceViewerHandle>(null);
  const [switching, setSwitching] = useState(false);
  const [section, setSection] = useState<SectionId | null>(null);
  const [technical, setTechnical] = useState<TechnicalPart | null>(null);

  const [picked, setPicked] = useState<AgeView | null>(null);
  const { age, level, who } = useAgeView({ session, sample: !!stored.demo, picked });
  // How many checks are listed first: the level they chose, else a short list under 19 and an adult's after.
  const analysisLevel: AnalysisLevel = useSyncExternalStore(noSubscribe, () => session?.level ?? loadProfile().level ?? (age === "adult" ? levelFromReading(level) : "beginner"), () => "beginner" as AnalysisLevel);
  const focusKey = useSyncExternalStore(noSubscribe, () => (session?.focusAreas ?? loadProfile().focusAreas ?? []).join(","), () => "");
  // Which way the batter said they bat, when this is their own shot.
  const said = useSyncExternalStore(noSubscribe, () => (stored.demo || answerHref ? null : loadProfile().handedness), () => null);
  const model = useMemo(() => present(p, analysisLevel, focusKey ? (focusKey.split(",") as FocusArea[]) : []), [p, analysisLevel, focusKey]);

  // The other defence the same tracks can be checked as, when this result itself points to it.
  const switchTo: TargetShot | null = onAnalyseAs ? pointsTo(p) : null;
  const sum = useMemo(() => plainSummary(p, { mediaKind: obs.media.kind, otherShot: switchTo, level, unchosen }), [p, obs.media.kind, switchTo, level, unchosen]);
  // Set against the batter's own model: its findings lead; where it couldn't be applied, Aline's stay and the reason is added.
  const lines: AnswerLine[] = modelCheck ? (modelCheck.applied ? modelCheck.lines : [...sum.lines.slice(0, 3), ...modelCheck.lines.slice(0, 1)]) : sum.lines;

  // The typed result every evidence view reads: outcome, events with uncertainty, what was withheld.
  // Timed like every other step ("[align:time] result contract …") so its cost shows on a phone.
  const result = useMemo(() => {
    timeStart("result contract");
    const r = buildResult(p, obs);
    timeEnd("result contract");
    return r;
  }, [p, obs]);

  const confirmed = p.analysis_status === "valid";
  const photo = p.mode === "posture_screen";
  const recordHref = p.requested_shot === "back_foot_defence" ? "/check?shot=back" : "/check?shot=front";
  const child = age === "child";
  const pickView = (view: AgeView) => {
    setPicked(view);
    (onView ?? keepSampleView)(view);
  };
  const whoFor = <Pills label="Who is this for?" hint="The result stays the same." options={AGE_VIEWS} value={age} onChange={pickView} />;

  // The row a person taps stays under their finger while another closes above it, then settles
  // at the top of the screen when it was opened.
  const tapped = useRef<{ id: SectionId; top: number } | null>(null);
  const rowTop = (id: SectionId) => document.getElementById(`${id}-row`)?.getBoundingClientRect().top ?? null;
  const choose = (id: SectionId, to: SectionId | null) => {
    const top = rowTop(id);
    tapped.current = top === null ? null : { id, top };
    setSection(to);
  };
  useLayoutEffect(() => {
    const was = tapped.current;
    tapped.current = null;
    const now = was && rowTop(was.id);
    if (!was || now === null) return;
    window.scrollBy(0, now! - was.top);
    if (section !== was.id) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(`${was.id}-row`)?.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
  }, [section]);

  const seek = (frame: number, metricId?: string) => {
    if (viewer.current) return viewer.current.seek(frame, metricId);
    // The viewer lives in Evidence: open it, then go.
    setSection("evidence");
    requestAnimationFrame(() => requestAnimationFrame(() => viewer.current?.seek(frame, metricId)));
  };
  const showTraining = !!p.plan || confirmed || positionGraded(p);
  const showComparison = useMemo(() => !!signatureOf(p, obs.media.fps) || !!otherAngle, [p, obs.media.fps, otherAngle]);

  const rows: Array<{ id: SectionId; name: string; hint: string; body: () => ReactNode }> = [
    ...(modelRow ? [{ id: "model" as const, name: "Your own model", hint: modelRow.hint, body: () => modelRow.body }] : []),
    ...(child && !canWatch(p, videoUrl, keyframes) ? [] : [{
      id: "evidence" as const,
      name: child ? "See your shot" : "Evidence",
      hint: child ? (p.plan ? "With the one thing to fix" : `Your ${photo ? "photo" : "clip"}, with what Aline saw`) : confirmed ? "The clip, with what Aline saw" : photo ? "The photo, with what Aline saw" : "What Aline saw, and why it can't say more",
      body: () => (
        <EvidenceSection
          p={p}
          obs={obs}
          result={result}
          model={model}
          level={level}
          age={age}
          viewer={viewer}
          videoUrl={videoUrl}
          mediaTimes={mediaTimes}
          keyframes={keyframes}
          reference={reference}
          onSeek={seek}
          onMore={() => {
            setTechnical("measures");
            choose("technical", "technical");
          }}
        />
      ),
    }]),
    ...(showTraining
      ? [
          {
            id: "training" as const,
            name: child ? "Practise this" : "Training",
            hint: !p.plan ? "What to do next" : child ? "What it should look like, and a drill" : "Your drill, and what comes after it",
            body: () => <TrainingSection p={p} obs={obs} level={level} age={age} keyframes={keyframes} recordHref={recordHref} />,
          },
        ]
      : []),
    ...(showComparison && !child
      ? [
          {
            id: "comparison" as const,
            name: "Comparison",
            hint: answerHref ? "Beside the textbook and other batters" : "Beside the textbook, other batters and your own shots",
            body: () => (
              <div className="space-y-10">
                {confirmed && !photo && <SideBySide p={p} obs={obs} keyframes={keyframes} previous={reference ?? null} age={age} />}
                {otherAngle && angleLink && <BothAngles payload={p} other={otherAngle} level={level} href={angleLink.href} unchosen={unchosen} />}
                <ComparePanel payload={p} fps={obs.media.fps} analysisId={analysisId} numbers={level !== "simple"} withYours={!answerHref} />
              </div>
            ),
          },
        ]
      : []),
    ...(confirmed && !child && !answerHref ? [{ id: "progress" as const, name: "Progress", hint: "Against your own usual", body: () => <ProgressSection baseline={baseline ?? []} metrics={p.metrics} numbers={level !== "simple"} /> }] : []),
    ...(child
      ? []
      : [
          {
            id: "technical" as const,
            name: "Technical details",
            hint: "How sure it is, and every measure",
            body: () => <TechnicalSection p={p} stored={stored} obs={obs} result={result} baseline={baseline} narrative={narrative} said={said} open={technical} onSeek={seek} />,
          },
        ]),
  ];

  const about = [p.demo ? "Sample" : title, calledLeft(p.handedness, said) ? "left-handed" : null].filter(Boolean).join(", ");
  const drill = !!p.plan && showTraining;
  const seeDrill = <button type="button" className="btn btn-ghost btn-lg" onClick={() => choose("training", "training")}>See the drill</button>;

  return (
    <DrawnAs value={who}>
    <div className="mx-auto max-w-5xl px-4 pb-12 pt-2 sm:px-6 sm:pt-6">
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-3">
        <Link href={back.href} className="-ml-1 inline-flex min-h-12 items-center gap-1 pr-3 text-fg-muted hover:text-fg">
          <Chevron size={18} className="rotate-180" /> {back.label}
        </Link>
        <div className="flex flex-wrap items-center gap-x-2">
          {canShare && (confirmed || positionGraded(p)) && <ShareResult p={p} filmed={filmed} obs={obs} age={age} who={who} verdict={sum.verdict} lines={lines} />}
          <Link href={printHref} prefetch={false} className="inline-flex min-h-12 items-center gap-2 pl-2 text-fg-muted hover:text-fg">
            <Download size={18} /> PDF
          </Link>
        </div>
      </div>

      {/* The answer, in at most five plain sentences. */}
      <section aria-labelledby="verdict" className="max-w-3xl pt-4 sm:pt-8">
        <div className="flex items-center justify-between gap-4 text-sm text-fg-muted big:flex-wrap">
          <span className="min-w-0">{about}</span>
          <Angle label={sum.angle.short} />
        </div>
        <h1 id="verdict" className="display mt-3 text-title sm:text-6xl"><WholeWords text={sum.verdict} /></h1>
        {modelCheck?.applied && <p className="mt-4 text-fg-muted">Checked against your model: {modelCheck.name}</p>}
        {lines.length > 0 && <AnswerLines lines={lines} className="mt-6 max-w-2xl" />}

        {/* One thing to do next. */}
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {switchTo ? (
            <button
              type="button"
              className="btn btn-primary btn-lg"
              disabled={switching}
              onClick={async () => {
                setSwitching(true);
                try {
                  await onAnalyseAs!(switchTo);
                } finally {
                  setSwitching(false);
                }
              }}
            >
              {switching ? "Checking…" : `Check as ${SHOT_NAME[switchTo].toLowerCase()}`}
            </button>
          ) : answerHref ? (
            <Link href={answerHref} className="btn btn-primary btn-lg">Answer this shot</Link>
          ) : p.demo ? (
            <Link href="/check" className="btn btn-primary btn-lg">Check your shot</Link>
          ) : !confirmed && markHref ? (
            <Link href={markHref} className="btn btn-primary btn-lg">Add ball and bat</Link>
          ) : drill ? (
            <button type="button" className="btn btn-primary btn-lg" onClick={() => choose("training", "training")}>{child ? "Practise this" : "See your drill"}</button>
          ) : (
            <Link href={photo || confirmed ? "/check" : recordHref} className="btn btn-primary btn-lg">{photo ? "Check a video" : confirmed ? "Check another shot" : "Film it again"}</Link>
          )}
          {switchTo ? null : answerHref || p.demo ? (
            drill && seeDrill
          ) : !confirmed && markHref ? (
            <Link href={recordHref} className="btn btn-ghost btn-lg">Film it again</Link>
          ) : drill ? (
            markHref ? <Link href={markHref} className="btn btn-ghost btn-lg">Add ball and bat</Link> : <Link href="/check" className="btn btn-ghost btn-lg">{photo ? "Check a video" : "Check another shot"}</Link>
          ) : null}
        </div>
        {notice && <p className="mt-4 max-w-xl text-sm text-fg-muted">{notice}</p>}
        {angleLink && (
          <Link href={angleLink.href} className="mt-4 inline-flex min-h-12 items-center gap-2 font-medium underline underline-offset-4">
            <Camera size={18} aria-hidden /> {angleLink.label}
          </Link>
        )}
        {/* Where the next step is to check it as the other defence, that result is the one to ask about. */}
        {asked && !switchTo && <div className="mt-8">{asked}</div>}
      </section>

      {p.demo && <div className="mt-9 max-w-md">{whoFor}</div>}

      <div className="mt-10 border-t border-line [overflow-anchor:none]">
        {coach}
        {rows.map((s) => {
          const open = section === s.id;
          return (
            <section key={s.id} id={`${s.id}-row`} aria-labelledby={`${s.id}-name`} className="scroll-mt-14 border-b border-line sm:scroll-mt-20">
              <h2>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={open ? "report-section" : undefined}
                  aria-labelledby={`${s.id}-name`}
                  aria-describedby={`${s.id}-hint`}
                  onClick={() => {
                    if (s.id === "technical") setTechnical(null);
                    choose(s.id, open ? null : s.id);
                  }}
                  className="flex min-h-[4.75rem] w-full items-center justify-between gap-4 py-3 text-left"
                >
                  <span className="min-w-0">
                    <span id={`${s.id}-name`} className="block text-lg font-semibold">{s.name}</span>
                    <span id={`${s.id}-hint`} className="mt-0.5 block text-sm text-fg-muted">{s.hint}</span>
                  </span>
                  <Chevron size={22} className={`shrink-0 text-fg-subtle transition-transform duration-200 ${open ? "rotate-90" : ""}`} />
                </button>
              </h2>
              {open && (
                <div id="report-section" className="pb-12 pt-3">
                  {s.body()}
                </div>
              )}
            </section>
          );
        })}
        {notes}
        {!p.demo && (
          <Fold as="h2" title="Who is this for?" hint={`Shown for ${AGE_VIEWS.find((v) => v.id === age)!.label.toLowerCase()}`}>
            <div className="max-w-md">
              <Pills label="Who is this for?" labelHidden options={AGE_VIEWS} value={age} onChange={pickView} />
              <p className="mt-3 text-sm text-fg-muted">The pictures and the words change. The result stays the same.</p>
            </div>
          </Fold>
        )}
      </div>

      {actions && <div className="mt-8 flex flex-wrap items-center gap-3">{actions}</div>}
    </div>
    </DrawnAs>
  );
}
