"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { decodeTracks, encodeTracks } from "@/engine/tracks-codec";
import { analyze } from "@/engine/analyze";
import { angleFamily } from "@/engine/angles";
import { compareToBaseline, type BaselineComparison } from "@/engine/baseline";
import type { AnalysisPayload, CaptureObservation, TargetShot } from "@/engine/types";
import { checkAgainstModel, modelLines, type PoseModel } from "@/engine/pose-model";
import { ageView, readingFor, type AgeView } from "@/lib/age-view";
import { listModels } from "@/lib/pose-models";
import { ownTitle, SHOT_NAME, shotOf } from "@/lib/shot-words";
import { confirmed, usualFrom } from "@/lib/usual";
import { deleteAnalysis, getAnalysis, getKeyframes, getTracks, isUnkept, listAnalyses, loadProfile, saveAnalysis, updateAnalysis, type StoredAnalysis } from "@/lib/store";
import { ANALYSIS_ID, currentUser, deleteFromCloud, loadCloudAnalysis, meetWords } from "@/lib/cloud";
import { Annotations } from "../coach/annotations";
import { CoachFeedback } from "../coach/coach-feedback";
import { sessionCapture, sessionMedia } from "@/lib/session-media";
import { ModelCheckPanel } from "./model-check-panel";
import { ReportView } from "./report-view";
import type { CompareReference } from "./evidence-viewer";
import { CloudSave } from "../cloud/cloud-save";
import { DeleteReport } from "./delete-report";
import { ShotNotes } from "./shot-notes";
import { WasItRight } from "./was-it-right";
import { holdUpdates } from "@/lib/fresh";

type State =
  | { kind: "loading" }
  | { kind: "missing" }
  /** Not on this device, and the account didn't answer in time (offline, or the service is busy). */
  | { kind: "unreachable" }
  | {
      kind: "ready";
      stored: StoredAnalysis;
      obs: CaptureObservation;
      keyframes: Record<number, string>;
      baseline: BaselineComparison[];
      reference: CompareReference | null;
      remote?: boolean;
      /** The batter's own words came in from their account just now: the boxes are filled again. */
      met?: boolean;
      /** From an account: whose it is, and whether that is someone who shares with the viewer (a coach's player). */
      ownerId?: string;
      shared?: boolean;
      /** The same ball from the other angle, when added and still on this device. */
      other?: { id: string; payload: AnalysisPayload } | null;
    };

// How long a report not on this device waits for the account before saying it couldn't reach it.
const CLOUD_WAIT_MS = 15_000;

export function LocalReport({ id }: { id: string }) {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "loading" });

  // The batter's own shot models on this device, and the one this shot is set against (kept with the analysis).
  const [models, setModels] = useState<PoseModel[]>([]);
  const [modelId, setModelId] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    // They live in this browser's storage: read them once the page is there.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setModels(listModels());
  }, []);
  const ready = state.kind === "ready" ? state : null;
  const usedId = modelId === undefined ? ready?.stored.session?.modelId ?? null : modelId;
  const model = models.find((m) => m.id === usedId) ?? null;
  const check = useMemo(() => (model && ready ? checkAgainstModel(model, ready.obs, ready.stored.payload) : null), [model, ready]);
  const numbers = useMemo(() => {
    if (!ready) return true;
    const profile = loadProfile();
    return readingFor(ready.shared ? "adult" : (ready.stored.session?.view ?? ageView(profile.ageBand)), ready.stored.session?.level ?? profile.level) !== "simple";
  }, [ready]);

  // A report still holding this session's video (playback, marking) isn't reloaded under the batter.
  useEffect(() => (sessionMedia.has(id) ? holdUpdates() : undefined), [id]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [kept, tracks] = await Promise.all([getAnalysis(id), getTracks(id)]);
      let stored: StoredAnalysis;
      if (!kept || !tracks) {
        const timeout = new Promise<"timeout">((r) => setTimeout(() => r("timeout"), CLOUD_WAIT_MS));
        const cloud = await Promise.race([loadCloudAnalysis(id).catch(() => "timeout" as const), timeout]);
        if (cloud === "timeout") return alive && setState({ kind: ANALYSIS_ID.test(id) ? "unreachable" : "missing" });
        if (!cloud) return alive && setState({ kind: "missing" });
        stored = { id, createdAt: cloud.payload.created_at, recordedAt: cloud.recordedAt, payload: cloud.payload, title: cloud.title, notes: cloud.notes, tags: cloud.tags, representative: cloud.representative, cloud: { syncedAt: cloud.recordedAt, owner: cloud.ownerId } };
        const viewer = await currentUser().catch(() => null);
        const shared = !!viewer && viewer.id !== cloud.ownerId;
        if (!alive) return;
        setState({ kind: "ready", stored, obs: cloud.obs, keyframes: cloud.keyframes, baseline: [], reference: null, remote: true, ownerId: cloud.ownerId, shared });
        // What is kept on a coach's device isn't this batter's.
        if (shared) return;
      } else {
        stored = kept;
        const otherId = stored.otherAngle;
        const [obs, keyframes, other] = await Promise.all([
          decodeTracks(tracks),
          getKeyframes(id, stored.payload.evidence_frames),
          otherId ? getAnalysis(otherId).then((o) => (o ? { id: otherId, payload: o.payload } : null)) : null,
        ]);
        if (!alive) return;
        // The report shows now; the comparisons with earlier analyses (inside its sections) follow.
        setState({ kind: "ready", stored, obs, keyframes, baseline: [], reference: null, other });
        meetWords(stored)
          .then((patch) => patch && alive && setState((s) => (s.kind === "ready" && s.stored.id === id ? { ...s, stored: { ...s.stored, ...patch }, met: true } : s)))
          .catch(() => {});
      }
      // Personal baseline from earlier valid analyses of the same shot on this device.
      const all = await listAnalyses();
      const earlier = confirmed(all, shotOf(stored)).filter((a) => a.id !== id && a.recordedAt <= stored.recordedAt);
      const baseline = compareToBaseline(stored.payload, usualFrom(earlier));
      // Compare: the most recent earlier confirmed defence filmed from the same camera
      // position by the same-handed batter (otherwise the two can't be laid over each other).
      let reference: CompareReference | null = null;
      const prev = earlier.find((a) => a.payload.camera_view === stored.payload.camera_view && a.payload.handedness === stored.payload.handedness);
      const c1 = stored.payload.events.find((e) => e.type === "contact")?.frame;
      const c2 = prev?.payload.events.find((e) => e.type === "contact")?.frame;
      if (prev && c1 !== undefined && c2 !== undefined) {
        const t = await getTracks(prev.id);
        if (t) reference = { obs: await decodeTracks(t), payload: prev.payload, label: prev.title, recordedAt: prev.recordedAt, contactSelf: c1, contactRef: c2 };
      }
      if (alive) setState((s) => (s.kind === "ready" && s.stored.id === id ? { ...s, baseline, reference } : s));
    })().catch(() => alive && setState({ kind: "missing" }));
    return () => {
      alive = false;
    };
  }, [id]);

  if (state.kind === "loading") return <ReportSkeleton />;
  if (state.kind === "unreachable")
    return (
      <div className="mx-auto max-w-2xl px-4 py-14 sm:px-6">
        <h1 className="display text-title sm:text-5xl">Couldn&apos;t reach your account</h1>
        <p className="mt-4 text-lg text-fg-muted">This report isn&apos;t on this device. Check your connection and try again.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <button type="button" className="btn btn-primary btn-lg" onClick={() => location.reload()}>Try again</button>
          <Link href="/sessions" className="btn btn-ghost btn-lg">Your shots</Link>
        </div>
      </div>
    );
  if (state.kind === "missing")
    return (
      <div className="mx-auto max-w-2xl px-4 py-14 sm:px-6">
        <h1 className="display text-title sm:text-5xl">This report isn&apos;t here</h1>
        <p className="mt-4 text-lg text-fg-muted">A report stays on the device that made it, unless it was saved to an account.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/sessions" className="btn btn-primary btn-lg">Your shots</Link>
          <Link href={`/signin?next=/report/${id}`} className="btn btn-ghost btn-lg">Sign in</Link>
        </div>
      </div>
    );

  const media = sessionMedia.get(id);
  const p: AnalysisPayload = state.stored.payload;
  /** What was set for this report, with something about it changed: a report saved before these were kept starts from the profile's. */
  const sessionWith = (patch: Partial<NonNullable<StoredAnalysis["session"]>>): NonNullable<StoredAnalysis["session"]> => {
    const profile = loadProfile();
    return { level: profile.level, focusAreas: profile.focusAreas, ...state.stored.session, ...patch };
  };
  const setSession = (patch: Partial<NonNullable<StoredAnalysis["session"]>>) => {
    const session = sessionWith(patch);
    setState((s) => (s.kind === "ready" && s.stored.id === id ? { ...s, stored: { ...s.stored, session } } : s));
    if (!state.remote) void updateAnalysis(id, { session });
  };
  // Bat and ball are hard to see automatically; while the clip is still open in this
  // session, the athlete can add them to unlock a full verdict.
  const canMark = !!media && sessionCapture.has(id) && p.mode !== "posture_screen" && (state.obs.ball.source === "none" || state.obs.bat.source === "none");
  // The shot was named as the other defence: re-check the same tracks as that shot, saved as a new report.
  const analyseAs = async (target: TargetShot) => {
    const newId = crypto.randomUUID();
    const { target: _asked, ...rest } = state.obs;
    void _asked;
    const obs: CaptureObservation = { ...rest, id: newId, ...(target !== "front_foot_defence" ? { target } : {}) };
    const createdAt = new Date().toISOString();
    const payload = analyze(obs, { analysisId: newId, createdAt });
    const urls = await getKeyframes(id, [...new Set([...p.evidence_frames, ...payload.evidence_frames])]);
    const keyframes: Record<number, Blob> = {};
    await Promise.all(Object.entries(urls).map(async ([f, u]) => void (keyframes[Number(f)] = await (await fetch(u)).blob())));
    const title = ownTitle(state.stored) ?? SHOT_NAME[target];
    await saveAnalysis({ id: newId, createdAt, recordedAt: state.stored.recordedAt, payload, title, notes: "", tags: [], representative: false, cloud: null }, await encodeTracks(obs), keyframes);
    if (media) sessionMedia.set(newId, media);
    const cap = sessionCapture.get(id);
    if (cap) sessionCapture.set(newId, { ...cap, title, createdAt, target, unchosen: false });
    router.push(`/report/${newId}`);
  };
  // Optional: the same ball from the other angle (a refined, combined result).
  const family = angleFamily(p);
  // Adding it needs this video's sound (to check the other is the same ball): while it is still open.
  const angleLink =
    state.remote || !family || state.obs.media.kind !== "video"
      ? null
      : state.other
        ? { href: `/angles?a=${id}&b=${state.other.id}`, label: "See both angles together" }
        : media
          ? { href: `/check?angle=${id}${p.requested_shot === "back_foot_defence" ? "&shot=back" : ""}`, label: family === "side" ? "Add the front angle of this ball" : "Add the side angle of this ball" }
          : null;
  const { ball, bat } = state.obs;
  const unseen = ball.source === "none" && bat.source === "none" ? "ball and bat" : ball.source === "none" ? "ball" : "bat";
  const day = new Date(state.stored.recordedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  const own = ownTitle(state.stored);
  return (
    <ReportView
      back={state.shared ? { href: `/coach?shot=${id}`, label: "Your players" } : { href: "/sessions", label: "Your shots" }}
      angleLink={angleLink}
      otherAngle={state.other ?? null}
      // A coach reads a player's report as an adult does.
      session={state.shared ? sessionWith({ view: state.stored.session?.view ?? "adult" }) : state.stored.session}
      onView={(view: AgeView) => setSession({ view })}
      payload={p}
      obs={state.obs}
      videoUrl={media?.url ?? null}
      mediaTimes={media?.mediaTimes ?? null}
      keyframes={state.keyframes}
      baseline={state.baseline}
      reference={state.reference}
      title={own ? `${own}, ${day}` : day}
      filmed={state.stored.recordedAt}
      analysisId={state.remote ? undefined : id}
      onAnalyseAs={state.remote ? undefined : analyseAs}
      unchosen={state.stored.session?.intended === null}
      printHref={`/report/${id}/print`}
      canShare={!state.shared}
      answerHref={state.shared ? `/coach?shot=${id}` : undefined}
      modelCheck={check && model ? { name: model.name, applied: check.applied, lines: modelLines(check, model, numbers) } : null}
      modelRow={
        models.length
          ? {
              hint: model ? model.name : "Set this shot against it",
              body: (
                <ModelCheckPanel
                  models={models}
                  modelId={model?.id ?? null}
                  check={check}
                  model={model}
                  numbers={numbers}
                  onChoose={(next) => {
                    setModelId(next);
                    setSession({ modelId: next });
                  }}
                />
              ),
            }
          : null
      }
      markHref={canMark ? `/check?mark=${id}` : null}
      notice={
        !state.remote && isUnkept(id)
          ? "This browser didn't keep this report: it goes when you close the page. Save the PDF to keep it."
          : canMark
          ? p.analysis_status === "valid"
            ? `Tap the ${unseen} in a few pictures, about 30 seconds, for the checks that need ${unseen === "ball and bat" ? "them" : "it"}.`
            : `Aline couldn't follow the ${unseen}. Tapping ${unseen === "ball and bat" ? "them" : "it"} in a few pictures, about 30 seconds, can confirm the shot.`
          : null
      }
      asked={
        state.remote || p.mode === "posture_screen" ? null : (
          <WasItRight
            shot={state.stored}
            onAnswer={async (played) => {
              await updateAnalysis(id, { played });
              setState((s) => (s.kind === "ready" && s.stored.id === id ? { ...s, stored: { ...s.stored, played } } : s));
            }}
          />
        )
      }
      coach={state.stored.cloud && !state.shared ? <CoachFeedback analysisId={id} /> : null}
      notes={
        <>
          {!state.shared && <ShotNotes key={String(!!state.met)} shot={state.stored} remote={state.remote} onChange={(patch) => setState((s) => (s.kind === "ready" && s.stored.id === id ? { ...s, stored: { ...s.stored, ...patch } } : s))} />}
          {state.stored.cloud && <Annotations analysisId={id} payload={p} ownerId={state.ownerId} />}
        </>
      }
      actions={
        // A coach looks; only the batter keeps or deletes it, on this device or in their account.
        state.shared ? null : (
          <>
            {!state.remote && <CloudSave key={String(!!state.stored.cloud)} id={id} onSaved={(cloud) => setState((s) => (s.kind === "ready" && s.stored.id === id ? { ...s, stored: { ...s.stored, cloud } } : s))} />}
            <DeleteReport
              inAccount={!!state.stored.cloud}
              onDelete={async () => {
                if (state.stored.cloud) await deleteFromCloud(id);
                if (!state.remote) await deleteAnalysis(id);
                router.push("/sessions");
              }}
            />
          </>
        )
      }
    />
  );
}

/** The report's first screen in outline while it is read from this device (a moment), so the page doesn't jump. */
function ReportSkeleton() {
  const bar = "rounded-full bg-line";
  return (
    <div className="mx-auto max-w-5xl px-4 pb-12 pt-2 sm:px-6 sm:pt-6" aria-busy="true">
      <span className="sr-only">Opening your report…</span>
      <div aria-hidden className="animate-pulse">
        <div className="flex min-h-12 items-center justify-between">
          <span className={`${bar} h-4 w-24`} />
          <span className={`${bar} h-4 w-12`} />
        </div>
        <div className="max-w-3xl pt-4 sm:pt-8">
          <div className="flex justify-between">
            <span className={`${bar} h-4 w-24`} />
            <span className={`${bar} h-4 w-24`} />
          </div>
          <span className={`${bar} mt-5 block h-8 w-11/12 sm:h-12`} />
          <span className={`${bar} mt-3 block h-8 w-3/5 sm:h-12`} />
          <div className="mt-8 max-w-2xl space-y-5">
            <span className={`${bar} block h-4 w-4/5`} />
            <span className={`${bar} block h-4 w-3/4`} />
            <span className={`${bar} block h-4 w-11/12`} />
          </div>
          <span className={`${bar} mt-10 block h-14 w-full sm:w-52`} />
        </div>
      </div>
    </div>
  );
}
