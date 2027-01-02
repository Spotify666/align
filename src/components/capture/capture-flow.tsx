"use client";

import { chosenModelId } from "@/lib/pose-models";
import { CricketLoader } from "./cricket-loader";
import { Fold } from "@/components/common/fold";
import { AddScreen } from "./add-screen";
import { TwoVideoStrip, type TwoSlots } from "./two-videos";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { analyze } from "@/engine/analyze";
import { analyzeUnchosen, askedAs, sharedShot, type Checked } from "@/engine/identify";
import { assessCapture } from "@/engine/quality";
import { encodeTracks, quantise } from "@/engine/tracks-codec";
import { type AnalysisPayload, type CameraPoint, type CaptureObservation, type CaptureQuality, type FrameQuality, type ImgPoint, type TargetShot, type Tier } from "@/engine/types";
import { readVideoTrack } from "@/lib/capture/mp4";
import { FrameQualitySampler } from "@/lib/capture/frame-quality";
import {
  bodyBox,
  detectFrame,
  detectPeople,
  detectStill,
  Follower,
  loadPersonDetector,
  decideDelegate,
  knownDelegate,
  loadPose,
  loadScanPose,
  loadStillPose,
  warmUp,
  roiAround,
  seek,
  setPictureArea,
  getPictureArea,
  areaPixels,
  fromArea,
  EMPTY,
  type Box,
  type PoseFrame,
  type Roi,
} from "@/lib/capture/pose";
import { batterCandidates, boxAt, findWindows, MAX_SCAN_SEC, scanVideo, verifyWindows, type BatterCandidate, type ScanResult } from "@/lib/capture/scan";
import { visionPool } from "@/lib/capture/vision-pool";
import { guessView, twoAngleView, viewFor } from "@/lib/capture/view-guess";
import { endsAtCut, strokeSegment } from "@/lib/capture/segments";
import { linkBack } from "@/lib/capture/link";
import { LumaTrack } from "@/lib/capture/picture-cuts";
import { CameraMotion } from "@/lib/capture/camera-motion";
import { playFrames } from "@/lib/capture/frames";
import { openDecoded, type DecodedVideo } from "@/lib/capture/decoder";
import { graphics, type AnyCanvas } from "@/lib/capture/canvas";
import { canvasBlob, loadPhotos, type PhotoLoad } from "@/lib/capture/photos";
import { feetHandedness, gripHandedness } from "@/lib/capture/grip";
import { buildObservation, EMPTY_MARKS, type Marks, type TrackingResult } from "@/lib/capture/build-observation";
import { checkedAgain, getAnalysis, getTracks, loadProfile, saveAnalysis, saveProfile, updateAnalysis, type LocalProfile } from "@/lib/store";
import { angleFamily, otherAngleView, type AngleFamily } from "@/engine/angles";
import { packSound } from "@/lib/pair";
import { clipForPairing, placeInPairing } from "@/lib/pair-kept";
import { handsHeight, sameBallTwoVideos, shotTime, type Movement } from "@/engine/same-ball";
import { soundEnvelope } from "@/lib/capture/audio";
import { holdUpdates } from "@/lib/fresh";
import { decodeTracks } from "@/engine/tracks-codec";
import { isSessionUrl, sessionCapture, sessionMedia } from "@/lib/session-media";
import { CaptureChecklist } from "../report/panels";
import { MarkEvidence } from "./mark-evidence";
import { MomentPicker } from "./moment-picker";
import { BatterPicker } from "./batter-picker";
import { ViewPicker } from "./view-picker";
import { Check, Chevron } from "../icons";
import { timeEnd, timeFlush, timeStart } from "@/lib/capture/timing";
import {
  GATE_SAMPLES,
  MAX_AUTO_TRIES,
  NO_GRAPHICS,
  SHOT_TITLE,
  VIDEO_EXT,
  WINDOW_SEC,
  bestWindow,
  cropFor,
  decodeMessage,
  estimatePlaybackFps,
  fmtTime,
  grabKeyframes,
  loaded,
  noPerson,
  pictureAreaOf,
  plainFailure,
  rank,
  resultWords,
  shotNote,
  snapshot,
  trackPlan,
  unseenChecks,
  verifyCandidates,
  type Attempt,
  type Meta,
  type Win,
} from "./flow-helpers";
import { track as logVisit } from "@/lib/visit";

// One screen to add a clip; everything after that runs on its own. Each automatic
// decision (which shot, which person, where the camera was) is shown as it is made,
// with a "Change" link — the athlete corrects only what is wrong.
/** A video with a result of its own, and where it was filmed from, when that is known. */
type Own = { id: string; family: AngleFamily | null };
type Phase = "add" | "working" | "shot" | "batter" | "view" | "blocked" | "mark" | "error";
type StageKey = "read" | "shot" | "batter" | "camera" | "check" | "track" | "report";
type StageState = "waiting" | "active" | "done";
type ViewChoice = "side_on" | "front_on" | "behind";

const VIDEO_STAGES: Array<[StageKey, string]> = [
  ["read", "Reading the video"],
  ["shot", "Finding the shot"],
  ["batter", "Finding the batter"],
  ["camera", "Camera position"],
  ["check", "Checking the recording"],
  ["track", "Tracking the body"],
  ["report", "Building your report"],
];
const PHOTO_STAGES: Array<[StageKey, string]> = [
  ["read", "Reading the photos"],
  ["batter", "Finding the batter"],
  ["camera", "Camera position"],
  ["report", "Building your report"],
];
const VIEW_TEXT: Record<ViewChoice, string> = { side_on: "side-on", front_on: "bowler's end", behind: "behind the batter" };

// Types, limits and video helpers live in flow-helpers.ts.

export function CaptureFlow() {
  const router = useRouter();
  // The new report's id, chosen when tracking starts so its page is fetched while the body is
  // tracked; it then opens the moment the report is saved, with no wait on the network.
  const nextReport = useRef<string | null>(null);
  const reportId = () => {
    if (!nextReport.current) {
      nextReport.current = crypto.randomUUID();
      router.prefetch(`/report/${nextReport.current}`, { kind: "full" } as unknown as Parameters<typeof router.prefetch>[1]);
    }
    return nextReport.current;
  };
  const [phase, setPhase] = useState<Phase>("add");
  // The shot to analyse: the back-foot defence when opened with ?shot=back, else the front-foot
  // defence. Follows the address when a link changes it while the page stays open.
  const params = useSearchParams();
  /** Checking this phone's clip for two phones filming one ball: the answer goes back to them. */
  const forPair = params.get("for") === "pair";
  const urlParam = params.get("shot");
  const urlShot: TargetShot = urlParam === "back" ? "back_foot_defence" : "front_foot_defence";
  const [shot, setShotState] = useState<TargetShot>(urlShot);
  // Whether the batter said which shot it is. Left unsaid, Aline tells (engine/identify.ts): it
  // checks for a front-foot defence, and for a back-foot one when the first result points there.
  const [chosen, setChosen] = useState(urlParam === "back" || urlParam === "front");
  const [seenUrlShot, setSeenUrlShot] = useState(urlParam);
  if (urlParam !== seenUrlShot) {
    setSeenUrlShot(urlParam);
    setShotState(urlShot);
    setChosen(urlParam === "back" || urlParam === "front");
  }
  const [profile, setProfile] = useState<LocalProfile>(() => loadProfile());
  const [tier] = useState<Tier>("quick");
  const [guardianOk, setGuardianOk] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [slow, setSlowState] = useState(1);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [scanProgress, setScanProgress] = useState(0);
  const [pick, setPick] = useState(0);
  const [win, setWin] = useState<Win | null>(null);
  const [cands, setCands] = useState<BatterCandidate[]>([]);
  const [batter, setBatter] = useState(0);
  const [still, setStill] = useState<string | null>(null);
  const [view, setView] = useState<ViewChoice>("side_on");
  const [bowlerSide, setBowlerSide] = useState<"left" | "right">("right");
  const [guess, setGuess] = useState<ViewChoice | null>(null);
  const [gate, setGate] = useState<CaptureQuality | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [tracking, setTracking] = useState<TrackingResult | null>(null);
  const [marks, setMarks] = useState<Marks>(EMPTY_MARKS);
  const [photoMode, setPhotoMode] = useState(false);
  // Photos with two batter-like people: the set being picked from, and its shape.
  const photoRes = useRef<{ res: PhotoLoad; at: number } | null>(null);
  const [photoAspect, setPhotoAspect] = useState<number | null>(null);
  const [stages, setStages] = useState<Partial<Record<StageKey, StageState>>>({});
  const [notes, setNotes] = useState<Partial<Record<StageKey, string>>>({});
  const [error, setError] = useState<{ title: string; body: string; again?: () => void; own?: Own[] } | null>(null);
  const [remark, setRemark] = useState<{ id: string; title: string; createdAt: string; recordedAt: string } | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  const bindVideo = (el: HTMLVideoElement | null) => {
    video.current = el;
    setVideoEl((cur) => (cur === el ? cur : el));
  };
  const mediaTimesRef = useRef<number[]>([]);
  // The running pipeline outlives the render that started it: read file and URL from refs.
  const fileRef = useRef<File | null>(null);
  const urlRef = useRef<string | null>(null);
  const [mediaTimes, setMediaTimes] = useState<number[]>([]);
  const abort = useRef<AbortController | null>(null);
  // The current automatic run. Every await checks it, so "Change" cancels cleanly.
  const run = useRef(0);
  // Latest choices, readable from inside a running pipeline.
  const job = useRef({
    meta: null as Meta | null,
    scan: null as ScanResult | null,
    win: null as Win | null,
    cands: [] as BatterCandidate[],
    batter: 0,
    view: "side_on" as ViewChoice,
    bowlerSide: "right" as "left" | "right",
    viewChosen: false,
    /** The camera position was read from the pose with confidence (not guessed, not chosen). */
    viewConfident: false,
    /** Two angles of one ball only: the side or front angle as its own check reads it (view-guess.ts `twoAngleView`). */
    viewTwo: false,
    shotChosen: false,
    slow: 1,
    tried: [] as number[],
    attempts: [] as Attempt[],
    /** Exact frame decoder for this file (MP4/MOV with a supported codec), else null: play through. */
    src: null as DecodedVideo | null,
    /** Batting hand read from the grip at the stance and the stroke, when clear. */
    hand: null as "right" | "left" | null,
    /** The shot asked for, fixed when a clip or photos are chosen. */
    target: "front_foot_defence" as TargetShot,
    /** The batter didn't say which shot: Aline tells, starting from the front-foot defence. */
    unchosen: false,
  });
  const setShot = (t: TargetShot | null) => {
    setShotState(t ?? "front_foot_defence");
    setChosen(t !== null);
    // Keep the choice in the address, so a reload or a shared link opens the same shot.
    const u = new URL(window.location.href);
    if (t === "back_foot_defence") u.searchParams.set("shot", "back");
    else if (t === "front_foot_defence") u.searchParams.set("shot", "front");
    else u.searchParams.delete("shot");
    window.history.replaceState(window.history.state, "", u);
  };

  useEffect(() => () => {
    if (url && !isSessionUrl(url)) URL.revokeObjectURL(url);
  }, [url]);
  useEffect(() => () => {
    abort.current?.abort();
    run.current++;
  }, []);
  // Fetch the on-device models while the athlete is choosing a clip: from the moment a picker or
  // the phone's camera opens (choosing or filming takes longer than the download). Not on arrival,
  // so a slow phone isn't busy before anything can be pressed (docs/13, Batch 8), and not on any
  // other touch: it is 20 MB, which someone only reading or scrolling here shouldn't pay for.
  useEffect(() => {
    const start = (e: Event) => {
      if (e.type === "click" && !(e.target instanceof HTMLInputElement && e.target.type === "file")) return;
      off();
      warmUp();
      visionPool()?.warm();
    };
    const off = () => (["click", "drop"] as const).forEach((e) => window.removeEventListener(e, start, true));
    (["click", "drop"] as const).forEach((e) => window.addEventListener(e, start, true));
    return off;
  }, []);

  // A new build waits while an analysis is under way (src/lib/fresh.ts).
  useEffect(() => (phase === "add" || phase === "error" ? undefined : holdUpdates()), [phase]);

  // Opened from a report to add the same ball from the other angle (optional, extra): the clip
  // goes through the usual steps, then the two are linked and shown together.
  const [pair, setPair] = useState<{ id: string; title: string; family: AngleFamily } | null>(null);
  const pairRef = useRef<typeof pair>(null);
  // Only two angles per ball: one already linked to another clip takes no third.
  const [paired, setPaired] = useState<{ a: string; b: string } | null>(null);
  // Two videos chosen together (side + front of one ball): the second waits while the first runs.
  const twoRef = useRef<{ second: File | null } | null>(null);
  // The first angle, for the same-ball check: its file (or session video) and when its shot was.
  const firstRef = useRef<{ id: string; media: Blob | null; shot: number | null; move?: Movement | null; checked?: Checked } | null>(null);
  const [twoStep, setTwoStep] = useState<1 | 2 | null>(null);
  // Both videos, shown together while they run; and the side/front slots on the Add screen.
  const [twoFiles, setTwoFiles] = useState<[File, File] | null>(null);
  const [twoOpen, setTwoOpen] = useState(false);
  const [slots, setSlots] = useState<TwoSlots>({ side: null, front: null });
  // The first of two videos is done and is the pair's first angle (two-video option only, not the
  // report's "Add the other angle" link): the second is read by that option's own angle check,
  // and a refused second goes back to the two slots with the first kept.
  const twoPairRef = useRef(false);
  const [twoPair, setTwoPair] = useState(false);
  /** Leave the two-video run: both slots editable again (the files chosen stay in them). */
  const endTwoPair = () => {
    twoPairRef.current = false;
    setTwoPair(false);
    pairRef.current = null;
    setPair(null);
    firstRef.current = null;
    twoRef.current = null;
    setTwoStep(null);
    setTwoFiles(null);
  };
  /** The second video of a two-video run whose first is done: only it is analysed. */
  const startSecondOfTwo = (f: File) => {
    const first = twoFiles?.[0];
    twoRef.current = null;
    setTwoStep(2);
    setTwoFiles(first ? [first, f] : null);
    triedAt.current = performance.now();
    job.current.target = shot;
    job.current.unchosen = !chosen;
    logVisit("analyse", `video, ${(f.size / 1e6).toFixed(1)} MB`);
    void startVideo(f);
  };
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("angle");
    if (!id) return;
    getAnalysis(id)
      .then(async (a) => {
        const family = a ? angleFamily(a.payload) : null;
        if (!a || !family) return;
        if (a.otherAngle && (await getAnalysis(a.otherAngle))) return setPaired({ a: id, b: a.otherAngle });
        // Its sound is needed to check the other video is the same ball: only while it is still open.
        const media = sessionMedia.get(id);
        if (!media) return;
        const tracks = await getTracks(id);
        const obs = tracks ? await decodeTracks(tracks) : null;
        firstRef.current = { id, media: await fetch(media.url).then((r) => r.blob()).catch(() => null), shot: obs ? shotTime(a.payload, obs) : null, move: obs ? handsHeight(obs) : null, ...(obs ? { checked: { payload: a.payload, obs } } : {}) };
        const next = { id, title: a.title, family };
        pairRef.current = next;
        setPair(next);
        // The same shot for both, unless Aline was left to tell: then this angle is read on its own too.
        setShotState(a.payload.requested_shot ?? "front_foot_defence");
        setChosen(a.session?.intended !== null);
      })
      .catch(() => undefined);
  }, []);

  // Opened from a report to add bat and ball marks (same browser session only).
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("mark");
    const cap = id ? sessionCapture.get(id) : null;
    const media = id ? sessionMedia.get(id) : null;
    const v = video.current;
    if (!id || !cap || !media || !v) return;
    (async () => {
      v.src = media.url;
      await loaded(v).catch(() => undefined);
      setUrl(media.url);
      urlRef.current = media.url;
      setTracking(cap.tracking);
      mediaTimesRef.current = media.mediaTimes ?? [];
      setMediaTimes(media.mediaTimes ?? []);
      setMarks({ ...EMPTY_MARKS, view: cap.view, bowlerSide: cap.bowlerSide });
      setView(cap.view);
      setBowlerSide(cap.bowlerSide);
      job.current.target = cap.target ?? "front_foot_defence";
      job.current.unchosen = cap.unchosen ?? false;
      setShotState(cap.target ?? "front_foot_defence");
      setRemark({ id, title: cap.title, createdAt: cap.createdAt, recordedAt: cap.recordedAt });
      setPhase("mark");
    })();
  }, []);

  const aspect = meta ? meta.width / meta.height : 16 / 9;
  const realFps = meta?.containerFps ? meta.containerFps * slow : null;
  const stageList = photoMode ? PHOTO_STAGES : VIDEO_STAGES;

  /** The second angle filmed from the wrong place: not used, and what to choose instead. */
  const wrongAngle = (want: "front_on" | "side_on", got: string): [string, string] => [
    want === "front_on" ? "Not the front angle" : "Not the side angle",
    `This video is filmed ${got === "side_on" ? "from the side" : got === "front_on" ? "from the front" : got === "behind" ? "from behind" : "at an angle"}, so it can't be put with the other. Choose a video of the same ball filmed from the ${want === "front_on" ? "front (the bowler's end)" : "side"}.`,
  ];
  /** `again`: the device gave up, not the recording, so the same one can be tried once more. `own`: the videos that have a result of their own all the same. */
  const fail = (title: string, body: string, again?: () => void, own?: Own[]) => {
    logVisit("failed", title);
    run.current++;
    setError({ title, body, again, own });
    setPhase("error");
  };
  const stage = (k: StageKey, st: StageState, note?: string) => {
    setStages((s) => ({ ...s, [k]: st }));
    if (note !== undefined) setNotes((n) => ({ ...n, [k]: note }));
  };
  const resetStages = (from: StageKey) => {
    const keys = VIDEO_STAGES.map(([k]) => k);
    const after = keys.slice(keys.indexOf(from));
    setStages((s) => Object.fromEntries(Object.entries(s).filter(([k]) => !after.includes(k as StageKey))));
    setNotes((n) => Object.fromEntries(Object.entries(n).filter(([k]) => !after.includes(k as StageKey))));
  };
  const setSlow = (s: number) => {
    job.current.slow = s;
    setSlowState(s);
  };
  const chooseWin = (w: Win, i: number) => {
    job.current.win = w;
    setWin(w);
    setPick(i);
  };
  // Re-render for scan progress at most ten times a second.
  const lastScanTick = useRef(0);
  // When the person chose what to analyse (for the visit log).
  const triedAt = useRef(0);
  const scanTick = (f: number) => {
    const now = performance.now();
    if (f < 1 && now - lastScanTick.current < 100) return;
    lastScanTick.current = now;
    setScanProgress(f);
  };

  function resetClip() {
    abort.current?.abort();
    nextReport.current = null;
    run.current++;
    job.current.src?.close();
    job.current = { meta: null, scan: null, win: null, cands: [], batter: 0, view: "side_on", bowlerSide: "right", viewChosen: false, viewConfident: false, viewTwo: false, shotChosen: false, slow: 1, tried: [], attempts: [], src: null, hand: null, target: job.current.target, unchosen: job.current.unchosen };
    setScan(null);
    setScanProgress(0);
    setWin(null);
    setCands([]);
    setBatter(0);
    setStill(null);
    setGate(null);
    setTracking(null);
    setMarks(EMPTY_MARKS);
    setSlowState(1);
    setStages({});
    setNotes({});
    setGuess(null);
    setProgress({ done: 0, total: 0 });
  }

  // ---------- Video: read → scan → shot ----------
  async function startVideo(f: File) {
    resetClip();
    if (graphics() === "none") return fail(NO_GRAPHICS.title, NO_GRAPHICS.body);
    const id = ++run.current;
    const alive = () => id === run.current;
    setPhotoMode(false);
    fileRef.current = f;
    const u = URL.createObjectURL(f);
    setUrl(u);
    urlRef.current = u;
    setPhase("working");
    stage("read", "active");
    timeStart("total");
    timeStart("read");
    const [track, decoded] = await Promise.all([readVideoTrack(f), openDecoded(f)]);
    const v = video.current!;
    try {
      v.src = u;
      await loaded(v);
    } catch {
      const msg = decodeMessage(f, track);
      return fail(msg.title, msg.body);
    }
    if (!alive()) return;
    if (!v.videoWidth || !v.videoHeight) return fail("No picture in this file", "The file plays but has no video image (audio only?). Choose the original video from your camera roll.");
    if (!Number.isFinite(v.duration) || v.duration < 0.5) return fail("Clip too short", "The clip must include the whole shot: start before the ball is bowled and stop after the follow-through.");
    let fps = track?.fps ?? null;
    let fpsSource: Meta["fpsSource"] = track ? "container" : "unknown";
    if (!fps && "requestVideoFrameCallback" in v) {
      fps = await estimatePlaybackFps(v);
      fpsSource = fps ? "playback" : "unknown";
    }
    if (!alive()) return;
    const m: Meta = { width: v.videoWidth, height: v.videoHeight, containerFps: fps, fpsSource, durationSec: v.duration };
    // Only when the decoder sees the picture exactly as the player does (size, orientation).
    job.current.src = decoded && decoded.width === m.width && decoded.height === m.height ? decoded : null;
    job.current.meta = m;
    setMeta(m);
    timeEnd("read");
    // Black bars round the picture (an upright video saved into a wide frame): people are then
    // looked for inside the picture itself (pose.ts), or a batter in a narrow picture is too
    // small for the person detector.
    const area = await pictureAreaOf(v).catch(() => null);
    setPictureArea(area);
    if (!alive()) return;
    stage(
      "read",
      "done",
      `${m.durationSec < 10 ? m.durationSec.toFixed(1) : Math.round(m.durationSec)} seconds of video${area ? ", inside black bars" : ""}`,
    );

    stage("shot", "active", "Getting ready (the first time takes longer)…");
    try {
      abort.current = new AbortController();
      const signal = abort.current.signal;
      // A returning device knows its pose path: get the tracking model ready during the scan.
      if (knownDelegate()) void loadPose().catch(() => undefined);
      // Short clips scan quickly on the page; splitting them costs more than it saves.
      // (The workers find people on whole frames: with bars, the scan stays on the page.)
      const pool = job.current.src && !area && Math.min(v.duration, MAX_SCAN_SEC) >= 8 ? visionPool() : null;
      stage("shot", "active", m.durationSec > 20 ? "Looking through the whole clip…" : "");
      timeStart("scan");
      let scanned: ScanResult | null = null;
      if (pool) {
        // The clip in parts side by side, each decoded on the page, its models in a worker
        // (the same samples as one pass on the page).
        scanned = await pool.scan(f, Math.min(v.duration, MAX_SCAN_SEC), v.videoWidth / Math.max(1, v.videoHeight), WINDOW_SEC, scanTick, signal).catch(() => null);
        if (!alive() || signal.aborted) return;
      }
      if (!scanned) {
        timeStart("models");
        const [det, scanPose] = await Promise.all([loadPersonDetector(), loadScanPose()]);
        timeEnd("models");
        if (!alive()) return;
        scanned = await scanVideo(v, det, WINDOW_SEC, scanTick, signal, scanPose, job.current.src);
      }
      // A back-foot defence keeps the head tall: find its strokes from movement, not from the head dropping.
      if (job.current.target === "back_foot_defence") scanned = { ...scanned, windows: findWindows(scanned.samples, WINDOW_SEC, scanned.scannedTo, { posture: false }) };
      timeEnd("scan");
      timeFlush();
      if (!alive() || signal.aborted) return;
      timeStart("verifyWindows");
      const res = { ...scanned, windows: await verifyWindows(v, await loadStillPose(), scanned) };
      timeEnd("verifyWindows");
      timeFlush();
      if (!alive()) return;
      job.current.scan = res;
      setScan(res);
      const best = bestWindow(res, []);
      const w = res.windows[best];
      chooseWin(w ? { start: w.start, end: w.end, peak: w.peak } : { start: 0, end: Math.min(m.durationSec, WINDOW_SEC), peak: Math.min(m.durationSec, WINDOW_SEC) / 2 }, best);
      job.current.tried = [best];
      stage("shot", "done", shotNote(res, best));
      await fromBatter(id);
    } catch (e) {
      if (alive()) fail(...plainFailure("Couldn't read this clip", e), () => void startVideo(f));
    }
  }

  // ---------- Batter → camera → check → track, each resumable after a "Change" ----------
  async function fromBatter(id: number) {
    const alive = () => id === run.current;
    const { scan: sc, win: w, meta: m } = job.current;
    if (!sc || !w || !m) return;
    const v = video.current!;
    stage("batter", "active");
    timeStart("batter");
    const { at, candidates } = batterCandidates(sc.samples, w);
    const cs = await verifyCandidates(v, candidates, w, at, m.width / m.height);
    if (!alive()) return;
    job.current.cands = cs;
    job.current.batter = 0;
    setCands(cs);
    setBatter(0);
    await seek(v, at);
    setStill(snapshot(v));
    timeEnd("batter");
    timeFlush();
    stage(
      "batter",
      "done",
      cs.length > 1 ? `${cs.length} people in view, following the one batting` : cs.length ? "Found the batter" : "No clear person found, so using the whole frame",
    );
    await fromCamera(id);
  }

  async function fromCamera(id: number) {
    const alive = () => id === run.current;
    const j = job.current;
    if (!j.win || !j.meta) return;
    stage("camera", "active");
    timeStart("camera");
    if (!j.viewChosen) {
      const v = video.current!;
      const stillPose = await loadStillPose();
      const c = j.cands[j.batter];
      const frames = [];
      // Stance and stroke: the stride at the stroke makes the front side's direction clearest.
      for (const t of [j.win.peak, j.win.start + (j.win.end - j.win.start) * 0.12]) {
        await seek(v, t);
        if (!alive()) return;
        frames.push(detectStill(stillPose, v, cropFor(c, t, j.meta)));
      }
      // The top hand on the handle is the front-side hand: this batter's own hand, whatever the profile says.
      j.hand = gripHandedness(frames.map((f) => f.body), j.meta.width / j.meta.height, 1)?.handedness ?? null;
      const g = guessView(frames, j.hand ?? profile.handedness);
      const choice = viewFor(g, forPair ? placeInPairing() : null);
      setGuess(g ? choice : null);
      j.view = choice;
      j.viewConfident = !!g?.confident;
      j.viewTwo = choice !== "behind" && twoAngleView(g, choice);
      setView(choice);
      // The second angle of a ball: clearly the wrong camera position, so stop before tracking.
      const want = pairRef.current ? otherAngleView(pairRef.current.family) : null;
      if (want && g?.confident && choice !== want) return fail(...wrongAngle(want, choice));
      if (g) {
        j.bowlerSide = g.bowlerSide;
        setBowlerSide(g.bowlerSide);
      }
    }
    timeEnd("camera");
    timeFlush();
    stage("camera", "done", `${VIEW_TEXT[j.view][0]!.toUpperCase()}${VIEW_TEXT[j.view].slice(1)}${j.viewChosen ? " (your choice)" : ""}`);
    await fromCheck(id);
  }

  async function fromCheck(id: number) {
    const alive = () => id === run.current;
    const j = job.current;
    if (!j.win || !j.meta || !j.scan) return;
    stage("check", "active");
    try {
      timeStart("gate");
      const q = await runGate(j.win, j.meta, j.cands[j.batter]);
      timeEnd("gate");
      timeFlush();
      if (!alive()) return;
      setGate(q);
      if (q.status === "fail") {
        // Try the next-best shot on its own before asking the athlete to do anything.
        const next = bestWindow(j.scan, j.tried);
        if (next >= 0 && j.tried.length < MAX_AUTO_TRIES && !j.shotChosen) {
          const w = j.scan.windows[next]!;
          j.tried.push(next);
          chooseWin({ start: w.start, end: w.end, peak: w.peak }, next);
          stage("shot", "done", `${shotNote(j.scan, next)}: the first one wasn't clear enough`);
          resetStages("batter");
          return fromBatter(id);
        }
        if (j.attempts.length) {
          // An earlier shot was analysed: report the clearest of those instead.
          const b = j.attempts.reduce((best, a) => (rank(a.payload) > rank(best.payload) ? a : best), j.attempts[0]!);
          mediaTimesRef.current = b.times;
          stage("check", "done", "This shot isn't usable, so using the earlier one");
          return finish(b.marks, b.tr);
        }
        stage("check", "done", "Not usable");
        setPhase("blocked");
        return;
      }
      const warns = q.checks.filter((c) => c.status === "warn").length;
      stage("check", "done", q.status === "pass" ? "Recording looks good" : `Good enough, with ${warns} ${warns === 1 ? "note" : "notes"} in the report`);
      await track(id);
    } catch (e) {
      if (alive()) fail(...plainFailure("Couldn't read this clip", e), () => void startVideo(fileRef.current!));
    }
  }

  /** Quality check on sampled frames of the shot, following the batter. */
  async function runGate(w: Win, m: Meta, c: BatterCandidate | undefined): Promise<CaptureQuality> {
    const v = video.current!;
    const stillPose = await loadStillPose();
    const a = m.width / m.height;
    const sampler = new FrameQualitySampler(a);
    const body: ImgPoint[][] = [];
    const quality: FrameQuality[] = [];
    let people = 1;
    const len = Math.min(w.end, m.durationSec) - w.start;
    const times = Array.from({ length: GATE_SAMPLES }, (_, i) => w.start + (len * (i + 0.5)) / GATE_SAMPLES);
    let follow: Roi | null = null;
    const at = (i: number, from: HTMLVideoElement | AnyCanvas) => {
      quality[i] = sampler.sample(from, i);
      // Where the scan saw the batter at this moment, else where pose last found them.
      let p = detectStill(stillPose, from, cropFor(c, times[i]!, m));
      if (!bodyBox(p.body) && follow) p = detectStill(stillPose, from, follow);
      const b = bodyBox(p.body);
      if (b) follow = roiAround(b, a, 0.32);
      people = Math.max(people, p.people);
      body[i] = p.body;
    };
    // Exact frames from the file when possible (same frames every run); else one pass
    // through the shot instead of a seek per sample.
    let missed: number[] | null = null;
    const src = job.current.src;
    if (src) missed = await src.read(times, (i, frame) => at(i, frame)).catch(() => null);
    if (!src || !missed) {
      const fd = 1 / (m.containerFps ?? 30);
      missed = await playFrames(v, times, (i) => at(i, v), { frameDur: fd, rate: 2, tolerance: fd * 1.5 });
    }
    for (const i of missed ?? times.map((_, k) => k)) {
      await seek(v, times[i]!);
      at(i, v);
    }
    const s = job.current.slow;
    // Judge the stroke itself: broadcast and edited clips open on a wide shot (the batter too
    // small to read) and cut away to the field after the shot. Only samples from 0.8 s before
    // to 0.6 s after the stroke's peak count (at least the five nearest it).
    const near = times.map((t, i) => ({ t, i })).sort((a, b) => Math.abs(a.t - w.peak) - Math.abs(b.t - w.peak));
    const keep = near
      .filter((x, k) => (x.t >= w.peak - 0.8 && x.t <= w.peak + 0.6) || k < 5)
      .map((x) => x.i)
      .sort((a, b) => a - b);
    if (keep.length < body.length) {
      const pick = <T,>(xs: T[]) => keep.map((i) => xs[i]!);
      body.splice(0, body.length, ...pick(body));
      const qs = pick(quality).map((q, k) => ({ ...q, frame: k }));
      quality.splice(0, quality.length, ...qs);
      times.splice(0, times.length, ...pick(times));
    }
    const probe: CaptureObservation = {
      schema: "align.observation/1",
      id: "probe",
      source: "browser_capture",
      demo: false,
      media: { kind: "video", width: m.width, height: m.height, fps: m.containerFps ? m.containerFps * s : null, fpsSource: m.fpsSource, durationMs: (len / s) * 1000, frameCount: body.length },
      tier,
      athlete: { handedness: profile.handedness, heightCm: profile.heightCm },
      camera: { view: job.current.view, bowlerSide: job.current.bowlerSide },
      calibration: { source: "none", metresPerUnit: null, stumpsX: null, groundY: null },
      // People overlapping the batter's region, not everyone on the field.
      quality: { frames: quality, maxPeople: people },
      t: times.map((t) => t * 1000),
      body,
      bat: { source: "none", handle: body.map(() => null), toe: body.map(() => null) },
      ball: { source: "none", points: body.map(() => null) },
      marks: { bounceFrame: null, contactFrame: null },
    };
    // How tall the scan found the batter, in the video's own pixels.
    const found = c ? (boxAt(c, w.peak) ?? c.box).h * m.height : null;
    return assessCapture(probe, found);
  }

  /** Track the batter frame by frame over the shot, then build the report. */
  async function track(id: number) {
    const alive = () => id === run.current;
    const j = job.current;
    const w = j.win;
    const m = j.meta;
    if (!m || !w) return;
    stage("track", "active");
    if (!remark) reportId();
    try {
      // The faster pose path on this device, decided once (on a frame of this shot) and then
      // kept, so the same clip always gives the same result here.
      timeStart("track.setup");
      await seek(video.current!, w.start + 0.5 / (m.containerFps ?? 30));
      await decideDelegate(video.current!);
      const [firstPose, det] = await Promise.all([loadPose(), loadPersonDetector()]);
      timeEnd("track.setup");
      let pose = firstPose;
      let cpuTried = false;
      const c = j.cands[j.batter];
      const a = m.width / m.height;
      const plan = trackPlan(w, m, j.slow);
      const { cFps, rFps, stride, count, key, every } = plan;
      const v = video.current!;
      const sampler = new FrameQualitySampler(a);
      const world: CameraPoint[][] = [];
      const out: TrackingResult = {
        t: [],
        body: [],
        world,
        depth: [],
        people: 1,
        quality: [],
        fps: rFps / stride,
        fpsSource: m.fpsSource,
        width: m.width,
        height: m.height,
        durationMs: ((count * stride) / rFps) * 1000,
        kind: "video",
      };
      const times = [...plan.times];
      const startRoi = () => roiAround(c ? (boxAt(c, w.start, 1) ?? c.box) : { x: 0, y: 0, w: 1, h: 1 }, a, 0.32);
      const follower = new Follower(c ? (boxAt(c, w.start, 1) ?? c.box) : { x: 0, y: 0, w: 1, h: 1 }, a);
      const qEvery = Math.max(1, Math.round(count / 24));
      // Start from where the chosen batter's hips are, so the first frame can't lock onto
      // someone else in the crop (the keeper right behind).
      const seedHip = (): [number, number] | null => {
        const b = c ? (boxAt(c, w.start, 1) ?? c.box) : null;
        return b ? [b.x + b.w / 2, b.y + b.h * 0.55] : null;
      };
      let prevHip: [number, number] | null = seedHip();
      let seen = 0;
      let done = 0;
      let ran = 0;
      // Some phones' GPU path loads but returns nothing: after 12 empty frames, start again on the CPU path.
      const gpuDead = () => !cpuTried && ran >= 12 && seen === 0;
      // Before the stroke, the batter is linked back from there through the person
      // detector, so a zoom or pan can't hand the tracking to someone else.
      const anchorBox = c ? (boxAt(c, w.peak, 0.35) ?? c.box) : null;
      // Every video, whatever the camera does: the batter is linked back from the stroke
      // through the person detector, every 0.08 s; the pose follower carries identity
      // between those checks. Frames before the link breaks (a cut, the batter out of
      // shot) aren't the batter's.
      let linked: Array<Box | null | undefined> | null = null;
      let firstLinked = 0;
      if (anchorBox && key > 0) {
        stage("track", "active", "Following the batter back from the shot…");
        timeStart("track.linkBack");
        const { idx, pre } = plan;
        const people: Box[][] = [];
        const look = (k: number, src: HTMLVideoElement | AnyCanvas) => {
          people[k] = detectPeople(det, src);
          return alive();
        };
        let missed: number[] | null = null;
        const pool = j.src ? visionPool() : null;
        if (j.src && pool) {
          // The page decodes each frame (its own pixels, as always) and hands the pixels to the
          // workers, which find the people in parallel: exactly the boxes the page would find.
          // A few frames at a time, so a high-resolution clip never queues up much memory.
          try {
            const redo: number[] = [];
            const chunk = 4 * pool.size;
            for (let s0 = 0; s0 < pre.length && alive(); s0 += chunk) {
              const jobs: Array<Promise<void>> = [];
              const miss = await j.src.read(
                pre.slice(s0, s0 + chunk),
                (k, frame) => {
                  const ctx = frame.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
                  // With black bars, the picture area only (as the page looks), boxes mapped back.
                  const ar = getPictureArea();
                  const r = ar ? areaPixels(ar, frame.width, frame.height) : { x: 0, y: 0, w: frame.width, h: frame.height };
                  const img = ctx.getImageData(r.x, r.y, r.w, r.h);
                  const back = (bs: Box[]) => (ar ? bs.map((b) => fromArea(b, r, frame.width, frame.height)) : bs);
                  jobs.push(pool.people(img).then((p) => void (people[s0 + k] = back(p)), () => void redo.push(s0 + k)));
                  return alive();
                },
                () => !alive(),
              );
              await Promise.all(jobs);
              redo.push(...miss.map((k) => s0 + k));
            }
            // Anything a worker couldn't do, the page does itself.
            const left = redo.length ? await j.src.read(redo.map((k) => pre[k]!), (i, frame) => look(redo[i]!, frame), () => !alive()) : [];
            missed = left.map((i) => redo[i]!);
          } catch {
            j.src = null; // decoder failed on this device: play through instead
          }
        } else if (j.src) {
          try {
            missed = await j.src.read(pre, (k, frame) => look(k, frame), () => !alive());
          } catch {
            j.src = null; // decoder failed on this device: play through instead
          }
        }
        if (!j.src) missed = await playFrames(v, pre, (k) => look(k, v), { frameDur: 1 / cFps, stop: () => !alive() });
        for (const k of missed ?? []) {
          if (!alive()) return;
          await seek(v, pre[k]!);
          look(k, v);
        }
        if (!alive()) return;
        timeEnd("track.linkBack");
        timeFlush();
        const steps = linkBack(people, anchorBox, idx.length - 1, a, Math.max(2, Math.round(0.3 / ((every * stride) / rFps))));
        linked = [];
        idx.forEach((i, k) => (linked![i] = steps[k]));
        const reached = idx.filter((_, k) => steps[k]);
        firstLinked = reached.length ? reached[0]! : key;
      }
      const luma = new LumaTrack(a);
      const motion = new CameraMotion(a);
      const at = (i: number, src: HTMLVideoElement | AnyCanvas) => {
        const mt = times[i]!;
        luma.take(i, src);
        // Before the link reaches back, not the batter's frames; on a linked check, re-anchor.
        const lb = linked && i <= key ? linked[i] : undefined;
        let p: PoseFrame;
        if (linked && i < firstLinked) p = EMPTY(prevHip);
        else {
          if (lb) {
            follower.roi = roiAround(lb, a, 0.32);
            prevHip = [lb.x + lb.w / 2, lb.y + lb.h * 0.55];
          }
          p = detectFrame(pose, src, 10 + Math.round(mt * 1000), prevHip, follower.roi);
          ran++;
          if (!follower.see(p) && follower.isLost && !lb) {
            // Lost (cut, zoom, occlusion): re-anchor on the nearest linked check before the
            // stroke, else the scan's box, else the detector.
            let anchor: Box | null = null;
            for (let d = 1; linked && i <= key && d <= every && !anchor; d++) anchor = linked[i - d] ?? linked[i + d] ?? null;
            anchor ??= c ? boxAt(c, mt, 0.3) : null;
            if (anchor) follower.roi = roiAround(anchor, a, 0.32);
            else follower.reacquire(detectPeople(det, src));
            p = detectFrame(pose, src, 11 + Math.round(mt * 1000), prevHip, follower.roi);
            follower.see(p);
          }
        }
        motion.take(i, src, bodyBox(p.body));
        if (bodyBox(p.body)) seen++;
        prevHip = p.hip;
        out.body[i] = p.body;
        world[i] = p.world;
        out.depth[i] = p.depth;
        out.people = Math.max(out.people, p.people);
        out.t[i] = Math.round(((i * stride) / rFps) * 1000 * 100) / 100;
        if (i % qEvery === 0) out.quality.push(sampler.sample(src, i));
        done++;
        if (done % 4 === 0) setProgress({ done, total: count });
      };
      const reset = () => {
        [out.body, out.depth, out.quality, out.t, world.length, seen, done, ran, prevHip] = [[], [], [], [], 0, 0, 0, 0, seedHip()];
        luma.reset();
        motion.reset();
        follower.roi = startRoi();
      };
      const pass = async () => {
        let missed: number[] | null = null;
        if (j.src) {
          // Exact frames decoded straight from the file: the same frames every run.
          try {
            missed = await j.src.read(times, (i, frame) => (at(i, frame), alive() && !gpuDead()), () => !alive());
          } catch {
            j.src = null; // decoder failed on this device: play through instead
            reset();
          }
        }
        // One play-through of the window, pausing on each frame (no per-frame seek).
        if (!j.src) missed = await playFrames(v, times, (i) => (at(i, v), alive() && !gpuDead()), { frameDur: 1 / cFps, stop: () => !alive() });
        for (const i of missed ?? times.map((_, k) => k)) {
          if (!alive() || gpuDead()) return;
          await seek(v, times[i]!);
          at(i, v);
        }
      };
      setProgress({ done: 0, total: count });
      timeStart("track.pass");
      await pass();
      timeEnd("track.pass");
      timeFlush();
      if (!alive()) return;
      if (gpuDead()) {
        cpuTried = true;
        pose = await loadPose({ cpu: true });
        reset();
        await pass();
        if (!alive()) return;
      }
      out.quality.sort((x, y) => x.frame - y.frame);
      setProgress({ done: count, total: count });
      // Keep only the camera shot that holds the stroke (broadcast cuts, replays).
      const [s0, s1] = strokeSegment(out.body, a, key, Math.round(1.0 * out.fps), undefined, luma.cuts());
      const atCut = endsAtCut(out.body, a, [s0, s1], luma.cuts());
      let note = "";
      // The camera's movement over the kept stretch, from its first frame.
      const shifts = motion.shifts().slice(s0, s1);
      const origin = shifts.find((v) => v) ?? null;
      out.cameraShift = origin ? shifts.map((v) => (v ? [v[0] - origin[0], v[1] - origin[1]] : null)) : undefined;
      if (s0 > 0 || s1 < out.body.length) {
        const t0 = out.t[s0] ?? 0;
        out.t = out.t.slice(s0, s1).map((t) => Math.round((t - t0) * 100) / 100);
        out.body = out.body.slice(s0, s1);
        out.world = world.slice(s0, s1);
        out.depth = out.depth.slice(s0, s1);
        out.quality = out.quality.filter((q) => q.frame >= s0 && q.frame < s1).map((q) => ({ ...q, frame: q.frame - s0 }));
        out.durationMs = ((s1 - s0) * stride * 1000) / rFps;
        times.splice(s1);
        times.splice(0, s0);
        seen = out.body.filter((b) => bodyBox(b)).length;
        out.trimmed = true;
        out.lost = !atCut;
        note = atCut ? ". A camera cut was skipped" : ". Lost sight of the batter for the rest";
      }
      // Camera position and batting hand from every tracked frame of the batter, not the two
      // probes read before tracking: the head says where the camera is; side-on, the front foot
      // in the stance (the one nearer the bowler) says which hand; else the grip at the stance
      // (bat held down) or the side nearer the camera; else the profile. A hand read from one or
      // two frames is never trusted over the profile: a stance with the bat raised behind puts
      // the bottom hand on top.
      const setup = out.body.slice(0, Math.max(3, Math.round(out.body.length * 0.2)));
      const grip = gripHandedness(setup, a, 3)?.handedness ?? null;
      // Read before the stroke, while the batter watches the bowler: at contact the head
      // bows over the ball and its depth reads poorly.
      const stroke = Math.max(0, Math.min(out.body.length, key - s0));
      const watching = (stroke >= 5 ? out.body.slice(0, stroke) : out.body).map((b, i) => ({ body: b, world: out.world[i] ?? [] }));
      const g = j.viewChosen ? null : guessView(watching, grip ?? j.hand ?? profile.handedness);
      if (g) {
        const choice = viewFor(g, forPair ? placeInPairing() : null);
        const two = choice !== "behind" && twoAngleView(g, choice);
        if (choice !== j.view) {
          j.view = choice;
          j.viewConfident = g.confident;
          j.viewTwo = two;
          setView(choice);
          setGuess(choice);
          stage("camera", "done", `${VIEW_TEXT[choice][0]!.toUpperCase()}${VIEW_TEXT[choice].slice(1)}`);
        } else {
          j.viewConfident = j.viewConfident || g.confident;
          j.viewTwo = j.viewTwo || two;
        }
        j.bowlerSide = g.bowlerSide;
        setBowlerSide(g.bowlerSide);
      }
      const sideOn = j.view !== "front_on" && j.view !== "behind";
      const feetHand = sideOn ? (feetHandedness(setup, a, j.bowlerSide, 3)?.handedness ?? null) : null;
      out.handedness = feetHand ?? (sideOn ? null : g?.handedness) ?? grip ?? undefined;
      out.sourceStartMs = (times[0] ?? 0) * 1000;
      mediaTimesRef.current = times;
      setMediaTimes(times);
      setTracking(out);
      stage("track", "done", `Followed through ${Math.round((seen / Math.max(1, out.body.length)) * 100)}% of the shot${note}`);
      const fm = { ...EMPTY_MARKS, view: j.view, bowlerSide: j.bowlerSide };
      setMarks(fm);
      await finish(fm, out);
    } catch (e) {
      if (alive()) fail(...plainFailure("Couldn't follow the batter", e), () => void startVideo(fileRef.current!));
    }
  }

  // ---------- Photos: read → batter → report ----------
  async function startPhotos(files: File[]) {
    resetClip();
    if (graphics() === "none") return fail(NO_GRAPHICS.title, NO_GRAPHICS.body);
    const id = ++run.current;
    setPhotoMode(true);
    fileRef.current = files[0] ?? null;
    setUrl(null);
    urlRef.current = null;
    setMeta(null);
    setPhase("working");
    stage("read", "active");
    setProgress({ done: 0, total: files.length });
    try {
      const res = await loadPhotos(files, (done, total) => {
        setProgress({ done, total });
        if (done > 0) stage("batter", "active");
      });
      if (id !== run.current) return;
      if (!res.items.length) {
        return fail(
          files.length === 1 ? "This photo can't be used" : "None of these photos can be used",
          res.failed.map((f) => `${f.name}: ${f.reason}`).join("\n") || "No photo could be decoded.",
        );
      }
      stage("read", "done", `${res.items.length} ${res.items.length === 1 ? "photo" : "photos"}${res.failed.length ? `, ${res.failed.length} skipped` : ""}`);
      const found = res.items.filter((i) => i.frame).length;
      if (!found) {
        // Say what was seen: no person at all, or a person whose joints couldn't be placed.
        const people = Math.max(...res.items.map((i) => i.seen.people));
        const px = Math.max(0, ...res.items.map((i) => i.seen.personPx ?? 0));
        return people
          ? fail(
              "Can't read the batter's body",
              `We can see ${people === 1 ? "a person" : `${people} people`}${px ? `, about ${px} px tall in the photo,` : ""} but couldn't place the joints of their body. Use a larger or sharper photo, with the batter fully in frame from head to feet.`,
            )
          : fail("No batter found", "We couldn't see a person in the photo. Use a photo with the whole batter in frame, head to feet, not too far away.");
      }
      stage("batter", "done", found === res.items.length ? "Found in every photo" : `Found in ${found} of ${res.items.length}`);
      await continuePhotos(res);
    } catch (e) {
      if (id === run.current) fail(...plainFailure("Couldn't read the photos", e), () => void startPhotos(files));
    }
  }

  /** Ask who bats in any photo where two people look alike; then analyse. */
  async function continuePhotos(res: PhotoLoad) {
    const at = res.items.findIndex((i) => i.frame && i.ambiguous);
    if (at >= 0) {
      const it = res.items[at]!;
      photoRes.current = { res, at };
      setPhotoAspect(res.width / res.height);
      setStill(it.canvas.toDataURL("image/jpeg", 0.85));
      setCands(it.options.map((o) => ({ box: o.box, persistence: 1, extent: o.box, bat: 0, track: [] })));
      setBatter(0);
      stage("batter", "active", res.items.length > 1 ? `Photo ${at + 1}: two people look alike` : "Two people look alike");
      setPhase("batter");
      return;
    }
    photoRes.current = null;
    // This batter's hand from the grip (top hand on the handle), else the profile's.
    const bodies = res.items.filter((i) => i.frame).map((i) => i.frame!.body);
    const hand = gripHandedness(bodies, res.width / res.height, 1)?.handedness ?? profile.handedness;
    const g = guessView(res.items.map((i) => i.frame), hand);
    const choice: ViewChoice = g && (g.view === "front_on" || g.view === "behind") ? g.view : "side_on";
    // Not clearly square-on: the stride and lean run partly toward the camera and read short,
    // so the photo is treated as taken at an angle (posture shown, not graded).
    const angled = !g || (g.view === "side_on" && !g.confident);
    stage("camera", "done", angled ? "At an angle, not square side-on" : `${VIEW_TEXT[choice][0]!.toUpperCase()}${VIEW_TEXT[choice].slice(1)}`);
    await analysePhotos(res, angled ? "oblique" : choice, g?.bowlerSide ?? "right", hand);
  }

  async function analysePhotos(photos: PhotoLoad, v: ViewChoice | "oblique", side: "left" | "right", hand: "right" | "left") {
    setPictureArea(null); // photos: the whole picture
    const use = photos.items.filter((i) => i.frame);
    const sampler = new FrameQualitySampler(photos.width / photos.height);
    const keyframes: Record<number, Blob> = {};
    for (let i = 0; i < use.length; i++) {
      const b = await canvasBlob(use[i]!.canvas, "image/webp", 0.82);
      if (b) keyframes[i] = b;
    }
    const tr: TrackingResult = {
      t: use.map((_, i) => i),
      body: use.map((i) => i.frame!.body),
      world: use.map((i) => i.frame!.world),
      depth: use.map((i) => i.frame!.depth),
      photoPhases: use.map((i) => i.phase),
      people: Math.max(1, ...use.map((i) => i.people)),
      quality: use.map((i, k) => sampler.sample(i.canvas, k)),
      fps: 0,
      fpsSource: "unknown",
      width: photos.width,
      height: photos.height,
      durationMs: 0,
      kind: "photo",
      handedness: hand,
    };
    setTracking(tr);
    await finish({ ...EMPTY_MARKS, view: v, bowlerSide: side }, tr, keyframes);
  }

  // ---------- Analyse, store locally, open the report ----------
  /**
   * The second video against the first: the same ball when the sound clearly lines up with the shot, or when the
   * batter's movement does (the hands rise, come down and stop at the same moments in both). Neither: why not.
   */
  async function notOneBall(payload: AnalysisPayload, obs: CaptureObservation): Promise<[string, string] | null> {
    const first = firstRef.current;
    const shotB = shotTime(payload, obs);
    stage("report", "active", "Checking it's the same ball, from your movement and the sound");
    // Without the moment of the shot in one of them there is nothing to line the two up by:
    // say that, not "different ball" (pair-decide.ts says the same for two phones).
    if (first?.shot == null || shotB == null)
      return ["Can't check it's the same ball", "Aline couldn't find the moment of the shot in one of the two videos, so it can't line them up. Film the whole shot in both, from before the bowler's run-up ends until after the follow-through."];
    const [ea, eb] = await Promise.all([soundEnvelope(first.media), soundEnvelope(fileRef.current)]);
    const two = sameBallTwoVideos({ a: ea, b: eb }, { a: first.move ?? null, b: handsHeight(obs) }, first.shot, shotB);
    if (two.verdict === "same") return null;
    return ["Not the same ball", "Aline couldn't match these two videos as one ball: your movement doesn't line up between them at the moment of the shot, and neither does the sound. Film one ball with two phones at the same time, one from the side and one from the front (the bowler's end)."];
  }

  async function finish(finalMarks: Marks, tr: TrackingResult | null = tracking, photoKeyframes?: Record<number, Blob>) {
    if (!tr) return;
    stage("report", "active", "Checking each part of the shot");
    timeStart("report");
    try {
      // Checked again with the ball and bat marked, a shot stays the same report, unless its first
      // result is already in the batter's account.
      const was = remark ? await getAnalysis(remark.id) : undefined;
      const id = remark && !was?.cloud ? remark.id : reportId();
      const unchosen = job.current.unchosen;
      const raw = buildObservation({ id, tracking: tr, marks: finalMarks, tier, handedness: tr.handedness ?? profile.handedness, heightCm: profile.heightCm, target: job.current.target });
      const createdAt = remark?.id === id ? remark.createdAt : new Date().toISOString();
      // Left unsaid, the shot is told by Aline: the front-foot analysis, or the back-foot one
      // when the first result itself points there (the report's own hand-off, done for the batter).
      const told = unchosen ? analyzeUnchosen(quantise(raw), { analysisId: id, createdAt }) : null;
      const obs = told ? told.obs : quantise(raw);
      let payload = told ? told.payload : analyze(obs, { analysisId: id, createdAt });
      let attempt: Attempt = { obs, payload, tr, marks: finalMarks, times: [...mediaTimesRef.current] };

      // A clip with several shots: if this one couldn't be confirmed either way (or the
      // batter turned out not to be fully in view), try the next one on its own, and
      // report the clearest result.
      const j = job.current;
      if (!remark && tr.kind === "video" && !j.shotChosen && j.scan) {
        j.attempts.push(attempt);
        const next = bestWindow(j.scan, j.tried);
        const unclear = payload.analysis_status === "uncertain_shot" || payload.analysis_status === "capture_failed";
        if (unclear && next >= 0 && j.tried.length < MAX_AUTO_TRIES) {
          const w = j.scan.windows[next]!;
          j.tried.push(next);
          chooseWin({ start: w.start, end: w.end, peak: w.peak }, next);
          stage("shot", "done", `${shotNote(j.scan, next)}: the last one wasn't clear enough`);
          resetStages("batter");
          return fromBatter(run.current);
        }
        attempt = j.attempts.reduce((best, a) => (rank(a.payload) > rank(best.payload) ? a : best), j.attempts[0]!);
        payload = attempt.payload;
        tr = attempt.tr;
        finalMarks = attempt.marks;
        mediaTimesRef.current = attempt.times;
        setMediaTimes(attempt.times);
        setTracking(attempt.tr);
      }
      // Why this video can't be one of a pair: it is still kept, with its own result.
      let refused: [title: string, body: string] | null = null;
      // Two videos chosen together: the first must be side-on or front-on, read by Aline itself.
      const firstOfTwo = !!twoRef.current?.second && !pairRef.current && !remark && tr.kind === "video";
      if (firstOfTwo && (j.viewChosen || !j.viewTwo || (finalMarks.view !== "side_on" && finalMarks.view !== "front_on")))
        refused = ["Camera angle not detected", `Aline couldn't tell whether ${fileRef.current?.name ?? "the first video"} is filmed from the side or the front, so the two can't be put together. Choose two videos of the same ball: one filmed from the side, one from the front (the bowler's end), each with the whole body in view.`];
      // The second angle of a ball is used only when Aline itself read its camera position, and
      // it is the missing one (front-on for a side-on first clip, side-on for a front-on one).
      const want = pairRef.current && !remark && tr.kind === "video" ? otherAngleView(pairRef.current.family) : null;
      if (want) {
        const seenView = finalMarks.view;
        if (j.viewChosen || !j.viewTwo)
          refused = ["Camera angle not detected", `Aline couldn't tell the camera angle of this video, so it can't be put with the other. Choose a video of the same ball filmed straight from the ${want === "front_on" ? "front (the bowler's end)" : "side"}, with your whole body in view.`];
        else if (seenView !== want) refused = wrongAngle(want, seenView);
        else refused = await notOneBall(payload, attempt.obs);
      }
      // Two videos of a shot the batter didn't name were each read on their own: the angle that is sure names it for both.
      const shared = want && !refused && unchosen && firstRef.current?.checked ? sharedShot(firstRef.current.checked.payload, payload) : null;
      if (shared && payload.requested_shot !== shared) {
        const obs = askedAs(attempt.obs, shared);
        payload = analyze(obs, { analysisId: id, createdAt });
        attempt = { ...attempt, obs, payload };
      } else if (shared) {
        const first = await getAnalysis(firstRef.current!.id);
        const obs = askedAs(firstRef.current!.checked!.obs, shared);
        // A result already in their account never changes there (a coach may have answered it).
        if (first && !first.cloud) await saveAnalysis({ ...first, payload: analyze(obs, { analysisId: first.id, createdAt: first.createdAt }) }, await encodeTracks(obs), {});
      }
      stage("report", "active", "Saving it on this device");
      const gz = await encodeTracks(attempt.obs);
      const keyframes = photoKeyframes ?? (tr.kind === "video" ? await grabKeyframes(video.current!, mediaTimesRef.current, payload.evidence_frames) : {});
      const f = fileRef.current;
      const clipUrl = urlRef.current;
      const name = f?.name?.replace(/\.[^.]+$/, "");
      // The shot the result is for (Aline's own answer when the batter didn't choose).
      const target: TargetShot = payload.requested_shot ?? "front_foot_defence";
      const title = remark?.title ?? (tr.kind === "photo" ? (tr.body.length > 1 ? `${tr.body.length} photos` : (name ?? "Photo")) : (name ?? SHOT_TITLE[target]));
      const recordedAt = remark?.recordedAt ?? (f?.lastModified ? new Date(f.lastModified).toISOString() : createdAt);
      const kept = checkedAgain(was, { id, createdAt, recordedAt, payload, title, notes: "", tags: [], representative: false, cloud: null, session: { level: profile.level, focusAreas: profile.focusAreas, intended: unchosen ? null : target, modelId: chosenModelId() } });
      await saveAnalysis(kept, gz, keyframes);
      if (was?.otherAngle && was.id !== id) await updateAnalysis(was.otherAngle, { otherAngle: id });
      if (clipUrl && tr.kind === "video") {
        sessionMedia.set(id, { url: clipUrl, mediaTimes: mediaTimesRef.current });
        sessionCapture.set(id, { tracking: tr, view: finalMarks.view === "front_on" || finalMarks.view === "behind" ? finalMarks.view : "side_on", bowlerSide: finalMarks.bowlerSide, title: kept.title, createdAt, recordedAt, target, unchosen });
      }
      if (refused) {
        timeEnd("report");
        timeEnd("total");
        return fail(...refused, undefined, [...(want ? [{ id: pairRef.current!.id, family: pairRef.current!.family }] : []), { id, family: angleFamily(payload) }]);
      }
      stage("report", "done", firstOfTwo && twoRef.current?.second ? "Saved. Now the second video" : "Opening it now");
      timeEnd("report");
      timeEnd("total");
      logVisit("result", `${resultWords(payload)} · ${Math.round((performance.now() - triedAt.current) / 1000)} s`);
      // The first of two videos: now the second, as the missing angle of the same ball.
      if (firstOfTwo && twoRef.current?.second) {
        const family = finalMarks.view === "side_on" ? "side" : "end";
        const next = { id, title, family } as const;
        pairRef.current = next;
        setPair(next);
        twoPairRef.current = true;
        setTwoPair(true);
        firstRef.current = { id, media: fileRef.current, shot: shotTime(payload, attempt.obs), move: handsHeight(attempt.obs), checked: { payload, obs: attempt.obs } };
        const second = twoRef.current.second;
        twoRef.current = { second: null };
        // The second video is the same ball: checked as the shot the batter named, or left to Aline again. An angle that
        // couldn't tell must not decide for the one that can; one shot is settled on once both are read.
        job.current.target = target;
        job.current.unchosen = unchosen;
        setShotState(target);
        setChosen(!unchosen);
        setTwoStep(2);
        void startVideo(second);
        return;
      }
      // The other angle of a ball already analysed: link the two and show them together.
      const pairWith = pairRef.current;
      if (pairWith && !remark && tr.kind === "video" && pairWith.id !== id) {
        await updateAnalysis(pairWith.id, { otherAngle: id });
        await updateAnalysis(id, { otherAngle: pairWith.id });
        router.push(`/angles?a=${pairWith.id}&b=${id}`);
        return;
      }
      // Checked for two phones filming one ball: back to them, with this as the phone's clip of it.
      if (forPair && tr.kind === "video") {
        const sound = await soundEnvelope(fileRef.current);
        if (clipForPairing(id, sound && packSound(sound))) return router.push("/check/pair");
      }
      router.push(`/report/${id}`);
    } catch (e) {
      fail(...plainFailure("Couldn't finish the report", e));
    }
  }

  const onFiles = (list: FileList | File[] | null) => {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    // A new choice from the Add screen leaves a two-video run whose second video was refused.
    if (twoPairRef.current) endTwoPair();
    const images = files.filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif|gif|bmp|avif)$/i.test(f.name));
    const videos = files.filter((f) => f.type.startsWith("video/") || VIDEO_EXT.test(f.name));
    const vid = videos[0];
    // One video, or two of the same ball (side + front). Never more.
    if (videos.length > 2 || (videos.length === 2 && pairRef.current))
      return fail("Too many videos", pairRef.current ? "Choose one video here: the other angle of the same ball." : "Aline takes 1 video, or at most 2 of the same ball: one filmed from the side and one from the front (the bowler's end), at the same time.");
    twoRef.current = videos.length === 2 ? { second: videos[1]! } : null;
    setTwoStep(videos.length === 2 ? 1 : null);
    setTwoFiles(videos.length === 2 ? [videos[0]!, videos[1]!] : null);
    triedAt.current = performance.now();
    job.current.target = shot;
    job.current.unchosen = !chosen;
    logVisit("analyse", vid ? `video, ${(vid.size / 1e6).toFixed(1)} MB` : images.length ? `${images.length} photo${images.length === 1 ? "" : "s"}` : "unsupported file");
    if (vid) return startVideo(vid);
    if (images.length) return startPhotos(images);
    fail("Unsupported file", `${files[0]!.name} isn't a video or photo this app can read. Use MP4 or MOV videos, or JPEG, PNG or WebP photos.`);
  };

  // ---------- Corrections: cancel the run, ask, resume from that point ----------
  const openChange = (p: "shot" | "batter" | "view") => {
    run.current++;
    abort.current?.abort();
    setPhase(p);
  };
  const resume = (from: "batter" | "camera" | "check") => {
    const id = ++run.current;
    resetStages(from);
    setPhase("working");
    if (from === "batter") void fromBatter(id);
    else if (from === "camera") void fromCamera(id);
    else void fromCheck(id);
  };

  // Each step opens at its top, whatever the one before was scrolled to, and a screen reader starts there.
  const stepBox = useRef<HTMLDivElement>(null);
  const shown = useRef(phase);
  useEffect(() => {
    if (shown.current === phase) return;
    shown.current = phase;
    window.scrollTo(0, 0);
    stepBox.current?.focus({ preventScroll: true });
  }, [phase]);

  // ---------- UI ----------
  return (
    <>
      {/* Rendered but invisible: browsers only report displayed frames for a video that is laid out. */}
      <video ref={bindVideo} muted playsInline preload="auto" aria-hidden className="pointer-events-none fixed left-0 top-0 h-px w-px opacity-0" />
      <div className={`mx-auto px-4 py-6 sm:px-6 sm:py-10 ${phase === "add" || phase === "working" ? "max-w-xl" : "max-w-3xl"}`}>
        <div key={phase} data-step={phase} ref={stepBox} tabIndex={-1} className="page-in space-y-6 outline-none">
            {phase === "add" && forPair && (
              <Link href="/check/pair" className="-ml-1 inline-flex min-h-12 items-center gap-1 pr-3 text-fg-muted hover:text-fg">
                <Chevron size={18} className="rotate-180" /> Back to your two phones
              </Link>
            )}
            {phase === "add" && (
              <AddScreen
                profile={profile}
                onProfile={(next) => {
                  setProfile(next);
                  saveProfile(next);
                }}
                guardianOk={guardianOk}
                onGuardian={() => setGuardianOk(true)}
                shot={chosen ? shot : null}
                onShot={setShot}
                pair={pair}
                paired={paired}
                two={{
                  open: twoOpen,
                  onOpen: setTwoOpen,
                  slots,
                  onSlots: setSlots,
                  first: twoFiles?.[0] ?? null,
                  again: twoPair,
                  onSecond: startSecondOfTwo,
                  onStartAgain: () => {
                    endTwoPair();
                    setTwoOpen(true);
                  },
                }}
                onFiles={onFiles}
              />
            )}

            {phase === "working" && (
              <>
                <div className="flex items-start justify-between gap-4 big:flex-col">
                  <div className="min-w-0">
                    <h1 className="display text-title sm:text-5xl">{stages.report === "done" ? "Opening your report…" : stages.report === "active" ? "Building your report…" : "Reading your shot…"}</h1>
                    <p className="mt-2 text-lg leading-snug text-fg-muted">{twoStep ? `Video ${twoStep} of 2. ` : ""}Keep this screen open.</p>
                  </div>
                  <CricketLoader />
                </div>
                {twoStep && twoFiles && <TwoVideoStrip run={{ files: twoFiles, step: twoStep, firstAngle: twoStep === 2 ? (pair?.family ?? null) : null }} />}
                <ol className="panel divide-y divide-line overflow-hidden" aria-label="Analysis progress">
                  {stageList.map(([k, label]) => {
                    const st = stages[k] ?? "waiting";
                    const change =
                      st === "done" && !photoMode
                        ? k === "shot" && (scan?.windows.length ?? 0) > 1
                          ? () => openChange("shot")
                          : k === "batter" && cands.length > 1
                            ? () => openChange("batter")
                            : k === "camera" && !pair
                              ? () => openChange("view")
                              : null
                        : null;
                    const pct =
                      k === "shot" ? scanProgress : (k === "track" || (photoMode && k === "read")) && progress.total ? progress.done / progress.total : null;
                    return (
                      <li key={k} className="step-row flex items-start gap-3 px-4 py-3" aria-current={st === "active" ? "step" : undefined}>
                        <StageIcon state={st} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-3 big:flex-wrap big:gap-y-0">
                            <span className={`transition-colors duration-300 ${st === "waiting" ? "text-fg-subtle" : "font-medium"}`}>{label}</span>
                            {change && (
                              <button onClick={change} aria-label={`Change: ${label}`} className="-my-3 -mr-2 inline-flex min-h-11 shrink-0 items-center px-2 text-sm font-medium text-fg underline underline-offset-4">
                                Change
                              </button>
                            )}
                          </div>
                          {notes[k] && <p key={notes[k]} className="step-note mt-0.5 text-sm text-fg-muted">{notes[k]}</p>}
                          {st === "active" && pct !== null && (
                            <div className="mt-2 h-1.5 w-full overflow-hidden rounded bg-line" role="progressbar" aria-valuenow={Math.round(pct * 100)} aria-valuemax={100}>
                              <div className="h-full bg-brand transition-all" style={{ width: `${Math.max(3, pct * 100)}%` }} />
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
                {!photoMode && meta && (meta.containerFps ?? 0) <= 60 && stages.check === "done" && (
                  <SlowExport slow={slow} onChange={(s) => {
                    setSlow(s);
                    const w = job.current.win;
                    if (w && meta) chooseWin({ ...w, end: Math.min(meta.durationSec, w.start + WINDOW_SEC * s) }, pick);
                    resume("check");
                  }} />
                )}
                <button className="btn btn-quiet w-full" onClick={() => { resetClip(); setPhase("add"); }}>Cancel</button>
              </>
            )}

            {phase === "shot" && scan && win && url && meta && (
              <>
                <MomentPicker
                  url={url}
                  windows={scan.windows}
                  selected={pick}
                  onSelect={(i) => {
                    const w = scan.windows[i];
                    if (w) chooseWin({ start: w.start, end: Math.min(meta.durationSec, w.start + Math.max(w.end - w.start, WINDOW_SEC * slow)), peak: w.peak }, i);
                  }}
                  current={win}
                  onAdjust={(s) => {
                    const w = job.current.win;
                    if (w) chooseWin({ start: s, end: Math.min(meta.durationSec, s + (w.end - w.start)), peak: Math.min(Math.max(w.peak, s), s + (w.end - w.start)) }, pick);
                  }}
                  duration={meta.durationSec}
                  windowMedia={WINDOW_SEC * slow}
                  scannedTo={scan.scannedTo}
                  cuts={scan.cuts}
                />
                <div className="flex flex-wrap gap-3">
                  <button
                    className="btn btn-primary flex-1 sm:flex-none"
                    onClick={() => {
                      job.current.tried = [pick];
                      job.current.attempts = [];
                      job.current.shotChosen = true;
                      stage("shot", "done", `${shotNote(scan, pick)} (your choice)`);
                      resume("batter");
                    }}
                  >
                    Use this shot
                  </button>
                </div>
              </>
            )}

            {phase === "batter" && still && (
              <>
                <BatterPicker image={still} aspect={photoMode && photoAspect ? photoAspect : aspect} candidates={cands} selected={batter} onSelect={(i) => { setBatter(i); job.current.batter = i; }} />
                <div className="flex flex-wrap gap-3">
                  <button
                    className="btn btn-primary w-full sm:w-auto"
                    onClick={() => {
                      stage("batter", "done", "The person you picked");
                      const pick = photoRes.current;
                      if (photoMode && pick) {
                        // Analyse the chosen person's skeleton (read for their box), then any other unclear photo.
                        const it = pick.res.items[pick.at]!;
                        const o = it.options[batter] ?? it.options[0]!;
                        Object.assign(it, { frame: o.frame, batter: o.box, ambiguous: false });
                        setPhase("working");
                        void continuePhotos(pick.res).catch((e) => fail(...plainFailure("Couldn't finish the report", e)));
                        return;
                      }
                      resume("camera");
                    }}
                  >
                    {photoMode ? "Analyse this person" : "Follow this person"}
                  </button>
                </div>
              </>
            )}

            {phase === "view" && (
              <>
                <ViewPicker
                  view={view}
                  bowlerSide={bowlerSide}
                  suggested={guess}
                  onView={(v) => { setView(v); job.current.view = v; }}
                  onBowlerSide={(s) => { setBowlerSide(s); job.current.bowlerSide = s; }}
                  image={still}
                  aspect={aspect}
                />
                <button
                  className="btn btn-primary w-full sm:w-auto"
                  onClick={() => {
                    job.current.viewChosen = true;
                    resume("camera");
                  }}
                >
                  Use this camera position
                </button>
              </>
            )}

            {phase === "blocked" && gate && meta && win && (
              <>
                <div>
                  <h1 className="display text-title sm:text-5xl">{twoStep ? `Video ${twoStep} can't be read yet` : "We can't read this clip yet"}</h1>
                  <p className="mt-2 text-lg leading-snug text-fg-muted">
                    {gate.checks.find((c) => c.status === "fail")?.correction ?? "The recording doesn't show enough of the batter."}{" "}
                    {twoStep === 2 ? "The first video's result is saved." : "Nothing was saved."}
                  </p>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                  {scan && scan.windows.length > 1 && <button className="btn btn-primary btn-lg" onClick={() => openChange("shot")}>Pick the shot myself</button>}
                  <button className={`btn btn-lg ${scan && scan.windows.length > 1 ? "btn-ghost" : "btn-primary"}`} onClick={() => { resetClip(); setPhase("add"); }}>Use another video</button>
                  {twoStep === 2 && pair && <Link className="btn btn-ghost btn-lg" href={`/report/${pair.id}`}>See the first result</Link>}
                </div>
                <div className="border-t border-line">
                  <Fold title="What was checked" hint={checked(noPerson(gate.checks) ? unseenChecks(gate.checks) : gate.checks)}>
                    <CaptureChecklist checks={noPerson(gate.checks) ? unseenChecks(gate.checks) : gate.checks} />
                    <p className="mt-3 text-sm text-fg-subtle">
                      Your video: {meta.width} by {meta.height}, {realFps ? `${Math.round(realFps)} pictures a second` : "frame rate unknown"}, {meta.durationSec < 10 ? `${meta.durationSec.toFixed(1)} seconds` : fmtTime(meta.durationSec)} long. Shot found at {meta.durationSec < 10 ? `${win.start.toFixed(1)} seconds` : fmtTime(win.start)}.
                    </p>
                  </Fold>
                  <Fold title="Put something right" hint="If Aline read the wrong person or camera position">
                    <div className="flex flex-wrap gap-3">
                      {cands.length > 1 && <button className="btn btn-ghost" onClick={() => openChange("batter")}>Pick the batter</button>}
                      <button className="btn btn-ghost" onClick={() => openChange("view")}>Change camera position</button>
                    </div>
                  </Fold>
                  {(meta.containerFps ?? 0) <= 60 && <SlowExport slow={slow} onChange={(s) => {
                    setSlow(s);
                    chooseWin({ ...win, end: Math.min(meta.durationSec, win.start + WINDOW_SEC * s) }, pick);
                    resume("check");
                  }} />}
                </div>
              </>
            )}

            {phase === "mark" && tracking && videoEl && (
              <MarkEvidence video={videoEl} tracking={tracking} mediaTimes={mediaTimes} marks={marks} onChange={setMarks} onDone={(m) => { setPhase("working"); void finish(m); }} />
            )}

            {phase === "error" && error && (
              <>
                <h1 className="display text-title sm:text-5xl">{error.title}</h1>
                <p className="whitespace-pre-line text-lg leading-snug text-fg-muted">{error.body}</p>
                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                  {error.again && <button className="btn btn-primary btn-lg" onClick={error.again}>Try again</button>}
                  <button className={`btn btn-lg ${error.again ? "btn-ghost" : "btn-primary"}`} onClick={() => { resetClip(); setPhase("add"); }}>Try another file</button>
                  {error.own ? null : pair ? <Link className="btn btn-ghost btn-lg" href={`/report/${pair.id}`}>Back to the report</Link> : <Link className="btn btn-ghost btn-lg" href="/guide">How to film</Link>}
                </div>
                {error.own && (
                  <div>
                    <p className="font-semibold">{error.own.length > 1 ? "You can still see both results" : "You can still see this video's result"}</p>
                    <div className="mt-3 flex flex-wrap gap-3">
                      {error.own.map((o, i) => (
                        <Link key={o.id} className="btn btn-ghost btn-lg" href={`/report/${o.id}`}>
                          {error.own!.length === 1 ? "See it" : o.family === error.own![1 - i]!.family || !o.family ? `Video ${i + 1}` : o.family === "side" ? "From the side" : "From the front"}
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
        </div>
      </div>
    </>
  );
}

function StageIcon({ state }: { state: StageState }) {
  if (state === "done")
    return (
      <span className="step-done mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand text-brand-fg" aria-label="done">
        <Check size={13} />
      </span>
    );
  if (state === "active")
    return (
      <span className="step-active mt-0.5 h-5 w-5 shrink-0" aria-label="in progress">
        <span className="block h-5 w-5 animate-spin rounded-full border-2 border-brand border-t-transparent" />
      </span>
    );
  return <span className="mt-0.5 h-5 w-5 shrink-0 rounded-full border-2 border-line-strong" aria-label="waiting" />;
}

/** How many of the recording checks need putting right, in words. */
const checked = (checks: CaptureQuality["checks"]) => {
  const bad = checks.filter((c) => c.status === "fail").length;
  return bad ? `${bad} of ${checks.length} to put right` : `${checks.length} checks`;
};

/** Asked quietly: only a clip saved as slow motion plays its time stretched. */
function SlowExport({ slow, onChange }: { slow: number; onChange: (s: number) => void }) {
  return (
    <Fold title="Filmed in slow motion?" hint={slow === 1 ? "Playing at real speed" : `Saved ${slow} times slower`}>
      <label className="block text-sm">
        <span className="text-fg-muted">Choose this if the video plays slowly on your phone too.</span>
        <select className="field mt-2" value={slow} onChange={(e) => onChange(Number(e.target.value))}>
          <option value={1}>No, it plays at real speed</option>
          <option value={4}>Yes, 4 times slower (120 a second)</option>
          <option value={8}>Yes, 8 times slower (240 a second)</option>
        </select>
      </label>
    </Fold>
  );
}
