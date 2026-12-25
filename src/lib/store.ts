"use client";
// On-device store (IndexedDB). Analyses work fully offline and signed-out; cloud
// sync is an explicit, consented action. Raw video is never written here.

import type { AnalysisLevel } from "@/engine/summary";
import type { AnalysisPayload, TargetShot } from "@/engine/types";

export interface StoredAnalysis {
  id: string;
  createdAt: string;
  recordedAt: string;
  payload: AnalysisPayload;
  title: string;
  notes: string;
  tags: string[];
  representative: boolean;
  cloud: { syncedAt: string } | null;
  /** Shared for comparison as a shot profile (numbers only): its id in the account. */
  sharedProfileId?: string | null;
  /** The same ball filmed from the other angle (side / front), when the batter added it. */
  otherAngle?: string | null;
  /** What the batter chose before this analysis, so the report can be reproduced: level and focus areas. */
  /** What the batter set for this check. `intended`: the shot they said it was; null when they left it to Aline; absent on analyses saved before the choice was optional. */
  session?: {
    level: AnalysisLevel | null;
    focusAreas: FocusAreaId[];
    intended?: TargetShot | null;
    /** The batter's own shot model this check is set against (src/lib/pose-models.ts); null or absent: Aline's ranges. */
    modelId?: string | null;
  };
}

/** The areas a batter can ask a report to lead with. Choosing none means the level's default. */
export const FOCUS_AREAS = [
  { id: "alignment", label: "Head and body alignment" },
  { id: "footwork", label: "Footwork and base" },
  { id: "balance", label: "Balance and weight transfer" },
  { id: "bat_contact", label: "Bat path and contact" },
  { id: "hands", label: "Hands, wrists and elbows" },
  { id: "timing", label: "Timing and movement sequence" },
  { id: "outcome", label: "Shot outcome" },
  { id: "reference", label: "Compare with a reference" },
] as const;
export type FocusAreaId = (typeof FOCUS_AREAS)[number]["id"];
export const ANALYSIS_LEVELS: ReadonlyArray<{ id: AnalysisLevel; label: string; says: string }> = [
  { id: "beginner", label: "Beginner", says: "Plain words, no numbers. The 7 checks that matter most." },
  { id: "amateur", label: "Amateur", says: "Cricket terms, with values where they help. Up to 14 checks." },
  { id: "professional", label: "Professional", says: "Every check, with its value and target." },
];

const DB = "align";
const VERSION = 1;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("analyses")) db.createObjectStore("analyses", { keyPath: "id" }).createIndex("recordedAt", "recordedAt");
      if (!db.objectStoreNames.contains("tracks")) db.createObjectStore("tracks");
      if (!db.objectStoreNames.contains("keyframes")) db.createObjectStore("keyframes");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(stores: string[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    const req = fn(t);
    t.oncomplete = () => resolve(req ? (req.result as T) : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export async function saveAnalysis(a: StoredAnalysis, tracks: Uint8Array, keyframes: Record<number, Blob>) {
  await tx(["analyses", "tracks", "keyframes"], "readwrite", (t) => {
    t.objectStore("analyses").put(a);
    t.objectStore("tracks").put(tracks, a.id);
    for (const [frame, blob] of Object.entries(keyframes)) t.objectStore("keyframes").put(blob, `${a.id}:${frame}`);
  });
}

export async function updateAnalysis(id: string, patch: Partial<Pick<StoredAnalysis, "title" | "notes" | "tags" | "representative" | "cloud" | "sharedProfileId" | "otherAngle" | "session">>) {
  const cur = await getAnalysis(id);
  if (!cur) return;
  await tx(["analyses"], "readwrite", (t) => {
    t.objectStore("analyses").put({ ...cur, ...patch });
  });
}

export const getAnalysis = (id: string) => tx<StoredAnalysis>(["analyses"], "readonly", (t) => t.objectStore("analyses").get(id));
export const getTracks = (id: string) => tx<Uint8Array>(["tracks"], "readonly", (t) => t.objectStore("tracks").get(id));

export async function listAnalyses(): Promise<StoredAnalysis[]> {
  const all = (await tx<StoredAnalysis[]>(["analyses"], "readonly", (t) => t.objectStore("analyses").getAll())) ?? [];
  return all.sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
}

export async function getKeyframes(id: string, frames: number[]): Promise<Record<number, string>> {
  const out: Record<number, string> = {};
  const db = await open();
  await Promise.all(
    frames.map(
      (f) =>
        new Promise<void>((resolve) => {
          const req = db.transaction(["keyframes"], "readonly").objectStore("keyframes").get(`${id}:${f}`);
          req.onsuccess = () => {
            if (req.result) out[f] = URL.createObjectURL(req.result as Blob);
            resolve();
          };
          req.onerror = () => resolve();
        }),
    ),
  );
  return out;
}

export async function deleteAnalysis(id: string) {
  const db = await open();
  const keys: IDBValidKey[] = await new Promise((resolve) => {
    const req = db.transaction(["keyframes"], "readonly").objectStore("keyframes").getAllKeys(IDBKeyRange.bound(`${id}:`, `${id}:￿`));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve([]);
  });
  await tx(["analyses", "tracks", "keyframes"], "readwrite", (t) => {
    t.objectStore("analyses").delete(id);
    t.objectStore("tracks").delete(id);
    for (const k of keys) t.objectStore("keyframes").delete(k);
  });
}

export async function deleteEverything() {
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
  try {
    localStorage.removeItem(PROFILE_KEY);
  } catch {
    /* storage unavailable */
  }
}

export async function storageEstimate() {
  const list = await listAnalyses();
  let tracks = 0;
  for (const a of list) tracks += (await getTracks(a.id))?.byteLength ?? 0;
  return { analyses: list.length, trackBytes: tracks, quota: (await navigator.storage?.estimate?.()) ?? null };
}

// ---------- Profile (local, signed-out) ----------

/** What a batter may tell Aline about their build. Each is optional; none is asked for before a first analysis. */
export const BODY_MEASUREMENTS = [
  { id: "armSpanCm", label: "Arm span", why: "Fingertip to fingertip, arms out. Sets the scale for reach.", min: 100, max: 240 },
  { id: "shoulderWidthCm", label: "Shoulder width", why: "Across the shoulders. Sets the scale for how far the shoulders turn.", min: 20, max: 70 },
  { id: "upperArmCm", label: "Upper arm", why: "Shoulder to elbow. Sets the scale for elbow height.", min: 15, max: 50 },
  { id: "forearmCm", label: "Forearm", why: "Elbow to wrist. Sets the scale for the hands.", min: 15, max: 45 },
  { id: "legLengthCm", label: "Leg length", why: "Hip to ankle. Sets the scale for stride and knee bend.", min: 50, max: 130 },
] as const;
export type BodyMeasurementId = (typeof BODY_MEASUREMENTS)[number]["id"];
export type BodyMeasurements = Record<BodyMeasurementId, number | null>;
export const NO_MEASUREMENTS: BodyMeasurements = { armSpanCm: null, shoulderWidthCm: null, upperArmCm: null, forearmCm: null, legLengthCm: null };

/** Ages as a batter picks them. Only the words of a report follow them, and only when no level is chosen. */
export const AGE_BANDS = [
  { id: "u13", label: "Under 13" },
  { id: "13_15", label: "13 to 15" },
  { id: "16_18", label: "16 to 18" },
  { id: "adult", label: "Adult" },
  { id: "masters", label: "Over 40" },
] as const;
export type AgeBand = (typeof AGE_BANDS)[number]["id"];
/** Under 18: a parent or guardian agrees first. */
export const isMinor = (age: AgeBand | null) => age === "u13" || age === "13_15" || age === "16_18";

export interface LocalProfile {
  handedness: "right" | "left";
  heightCm: number | null;
  ageBand: AgeBand | null;
  skill: "beginner" | "club" | "academy" | "elite" | null;
  /** Optional body measurements (cm); null = not provided. Kept on this device. */
  body: BodyMeasurements;
  /** The analysis level the batter chose; null until they choose (wording then follows the age band). */
  level: AnalysisLevel | null;
  focusAreas: FocusAreaId[];
  displayName: string;
  consentProcessing: boolean;
  retentionDays: number;
}

const PROFILE_KEY = "align.profile.v1";
export const DEFAULT_PROFILE: LocalProfile = {
  handedness: "right",
  heightCm: null,
  ageBand: null,
  skill: null,
  displayName: "",
  consentProcessing: false,
  retentionDays: 14,
  body: NO_MEASUREMENTS,
  level: null,
  focusAreas: [],
};

export function loadProfile(): LocalProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    return raw ? { ...DEFAULT_PROFILE, ...JSON.parse(raw) } : DEFAULT_PROFILE;
  } catch {
    return DEFAULT_PROFILE;
  }
}

export function saveProfile(p: LocalProfile) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  } catch {
    /* private mode: profile lasts for this session only */
  }
}
