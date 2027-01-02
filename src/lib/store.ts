"use client";
// On-device store (IndexedDB). Analyses work fully offline and signed-out; cloud
// sync is an explicit, consented action. Raw video is never written here.

import type { Played } from "./test-shots";
import type { AnalysisLevel } from "@/engine/summary";
import type { AnalysisPayload, TargetShot } from "@/engine/types";
import type { AgeView } from "./age-view";
import { keep, recall } from "./keep";
import { forgetModels } from "./pose-models";

export interface StoredAnalysis {
  id: string;
  createdAt: string;
  recordedAt: string;
  payload: AnalysisPayload;
  title: string;
  notes: string;
  tags: string[];
  representative: boolean;
  /** Saved to an account: when, whose (unknown for shots saved before 2026-12-26), and whether the
   * batter's own words for it (name, notes, tags) changed here without reaching it. */
  cloud: { syncedAt: string; owner?: string; behind?: boolean } | null;
  /** Shared for comparison as a shot profile (numbers only): its id in the account. */
  sharedProfileId?: string | null;
  /** The same ball filmed from the other angle (side / front), when the batter added it. */
  otherAngle?: string | null;
  /** Which shot the batter says it really was (lib/test-shots.ts). Kept on this device; the result never changes with it. */
  played?: Played;
  /** What the batter set for this check. `intended`: the shot they said it was; null when they left it to Aline; absent on analyses saved before the choice was optional. */
  session?: {
    level: AnalysisLevel | null;
    focusAreas: FocusAreaId[];
    intended?: TargetShot | null;
    /** The batter's own shot model this check is set against (src/lib/pose-models.ts); null or absent: Aline's ranges. */
    modelId?: string | null;
    /** Who this report is drawn for, when someone chose it on the report; absent: the profile's age decides (lib/age-view.ts). */
    view?: AgeView | null;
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

/** A picture as a browser keeps it: as bytes where it won't take a Blob (Safari's private windows). */
type Picture = Blob | { type: string; bytes: ArrayBuffer };
const asBlob = (p: Picture) => (p instanceof Blob ? p : new Blob([p.bytes], { type: p.type }));

/** Reports this browser refused to store: here until the page is closed, and each says so. */
const unkept = new Map<string, { stored: StoredAnalysis; tracks: Uint8Array; pictures: Record<number, Blob> }>();
/** This report couldn't be stored: it goes when the page is closed. */
export const isUnkept = (id: string) => unkept.has(id);

/** The browser keeps nothing for Aline: its storage is switched off. */
class NoStorage extends Error {}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB, VERSION);
    } catch (e) {
      return reject(new NoStorage(String(e)));
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("analyses")) db.createObjectStore("analyses", { keyPath: "id" }).createIndex("recordedAt", "recordedAt");
      if (!db.objectStoreNames.contains("tracks")) db.createObjectStore("tracks");
      if (!db.objectStoreNames.contains("keyframes")) db.createObjectStore("keyframes");
    };
    req.onsuccess = () => {
      const db = req.result;
      // "Delete everything" in another tab isn't held up by this one.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(stores: string[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open().catch(async (e) => {
    if (e instanceof NoStorage) throw e;
    // Safari can lose hold of its storage while a page sleeps; the next try finds it again.
    await new Promise((r) => setTimeout(r, 200));
    return open();
  });
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const t = db.transaction(stores, mode);
      let req: IDBRequest<T> | void;
      // What fails is undone here, not left to the browser: Safari refuses a picture and then
      // neither ends the transaction nor cancels it.
      t.onerror = (e) => {
        reject((e.target as IDBRequest | null)?.error ?? t.error ?? new Error("The browser refused to store this"));
        t.abort();
      };
      t.onabort = () => reject(t.error ?? new Error("The browser refused to store this"));
      t.oncomplete = () => resolve(req ? req.result : undefined);
      try {
        req = fn(t);
      } catch (e) {
        reject(e);
        t.abort();
      }
    });
  } finally {
    db.close();
  }
}

/** A read, where a browser that keeps nothing simply has nothing. */
const read = <T>(stores: string[], fn: (t: IDBTransaction) => IDBRequest<T> | void) =>
  tx<T>(stores, "readonly", fn).catch((e) => {
    if (e instanceof NoStorage) return undefined;
    throw e;
  });

export async function saveAnalysis(a: StoredAnalysis, tracks: Uint8Array, keyframes: Record<number, Blob>) {
  const put = (pictures: Record<number, Picture>) =>
    tx(["analyses", "tracks", "keyframes"], "readwrite", (t) => {
      t.objectStore("analyses").put(a);
      t.objectStore("tracks").put(tracks, a.id);
      for (const [frame, picture] of Object.entries(pictures)) t.objectStore("keyframes").put(picture, `${a.id}:${frame}`);
    });
  const inBytes = async () => {
    const out: Record<number, Picture> = {};
    for (const [frame, blob] of Object.entries(keyframes)) out[Number(frame)] = { type: blob.type, bytes: await blob.arrayBuffer() };
    return put(out);
  };
  try {
    await put(keyframes).catch(inBytes);
    unkept.delete(a.id);
    askToKeep();
  } catch (e) {
    // The check itself worked: it is shown, and the report says it won't last.
    console.warn("[align] this browser didn't store the report", e);
    unkept.set(a.id, { stored: a, tracks, pictures: { ...unkept.get(a.id)?.pictures, ...keyframes } });
  }
}

/**
 * A shot checked again with the ball and bat marked: the new result, with everything the batter wrote on
 * it and chose for it kept. `next.id` is another one when the first is already in their account, where a
 * result never changes (a coach may have answered it): both are then kept, and only the first is the
 * one shared.
 */
export function checkedAgain(was: StoredAnalysis | undefined, next: StoredAnalysis): StoredAnalysis {
  if (!was) return next;
  return {
    ...next,
    title: was.title,
    notes: was.notes,
    tags: was.tags,
    representative: was.representative,
    otherAngle: was.otherAngle,
    ...(was.played ? { played: was.played } : {}),
    session: was.session ? { ...was.session, intended: next.session?.intended } : next.session,
    ...(next.id === was.id ? { sharedProfileId: was.sharedProfileId } : {}),
  };
}

/** Asks the browser not to clear the reports when the device runs short of space. Firefox would put the question to the person, so it isn't asked there. */
function askToKeep() {
  if (!/Firefox/.test(navigator.userAgent)) void navigator.storage?.persist?.().catch(() => undefined);
}

/** Read and written in one go: two changes a moment apart (a note left by tapping the tick under it) both stay. */
export async function updateAnalysis(id: string, patch: Partial<Pick<StoredAnalysis, "title" | "notes" | "tags" | "representative" | "cloud" | "sharedProfileId" | "otherAngle" | "session" | "played">>) {
  const here = unkept.get(id);
  if (here) return void (here.stored = { ...here.stored, ...patch });
  await tx(["analyses"], "readwrite", (t) => {
    const all = t.objectStore("analyses");
    const found = all.get(id) as IDBRequest<StoredAnalysis | undefined>;
    found.onsuccess = () => {
      if (found.result) all.put({ ...found.result, ...patch });
    };
  });
}

export const getAnalysis = async (id: string) => unkept.get(id)?.stored ?? read<StoredAnalysis>(["analyses"], (t) => t.objectStore("analyses").get(id));
export const getTracks = async (id: string) => unkept.get(id)?.tracks ?? read<Uint8Array>(["tracks"], (t) => t.objectStore("tracks").get(id));

export async function listAnalyses(): Promise<StoredAnalysis[]> {
  const all = [...[...unkept.values()].map((u) => u.stored), ...((await read<StoredAnalysis[]>(["analyses"], (t) => t.objectStore("analyses").getAll())) ?? [])];
  return all.sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
}

export async function getKeyframes(id: string, frames: number[]): Promise<Record<number, string>> {
  const out: Record<number, string> = {};
  const show = (f: number, p: Picture | undefined) => {
    if (p) out[f] = URL.createObjectURL(asBlob(p));
  };
  const here = unkept.get(id);
  if (here) for (const f of frames) show(f, here.pictures[f]);
  else
    await read(["keyframes"], (t) => {
      for (const f of frames) {
        const req: IDBRequest<Picture | undefined> = t.objectStore("keyframes").get(`${id}:${f}`);
        req.onsuccess = () => show(f, req.result);
      }
    }).catch(() => undefined); // a report without its pictures is still the report
  return out;
}

export async function deleteAnalysis(id: string) {
  if (unkept.delete(id)) return;
  await tx(["analyses", "tracks", "keyframes"], "readwrite", (t) => {
    t.objectStore("analyses").delete(id);
    t.objectStore("tracks").delete(id);
    t.objectStore("keyframes").delete(IDBKeyRange.bound(`${id}:`, `${id}:\uffff`));
  });
}

/** An account that is no more: the shots stay on this device, no longer said to be saved in it. */
export async function forgetAccount(owner: string) {
  for (const a of await listAnalyses()) if (a.cloud && (a.cloud.owner ?? owner) === owner) await updateAnalysis(a.id, { cloud: null, sharedProfileId: null });
}

/** Every report, picture and tracked point, the shot models and the profile. */
export async function deleteEverything() {
  unkept.clear();
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("open in another tab"));
  });
  keep(PROFILE_KEY, null);
  keep(SHOWN_HAND, null);
  showHand();
  forgetModels();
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
    const raw = recall(PROFILE_KEY);
    return raw ? { ...DEFAULT_PROFILE, ...JSON.parse(raw) } : DEFAULT_PROFILE;
  } catch {
    return DEFAULT_PROFILE;
  }
}

export function saveProfile(p: LocalProfile): void {
  // Their own hand, newly said, is the one drawn from here on.
  if (p.handedness !== loadProfile().handedness) keep(SHOWN_HAND, null);
  keep(PROFILE_KEY, JSON.stringify(p));
  showHand();
}

/**
 * Which way the batter on the landing page and Home bats: the way asked for there, else the profile's, else right-handed.
 * Asking there changes the picture only, never the profile, which a check goes by when a clip doesn't say
 * (the first styles read it too: app/layout.tsx).
 */
export type Hand = LocalProfile["handedness"];
const SHOWN_HAND = "align.shown-hand";
export const shownHand = (): Hand => {
  const asked = recall(SHOWN_HAND);
  return asked === "left" || asked === "right" ? asked : loadProfile().handedness;
};
export function askHand(hand: Hand): void {
  keep(SHOWN_HAND, hand);
  showHand();
}
function showHand(): void {
  if (typeof document === "undefined") return;
  if (shownHand() === "left") document.documentElement.dataset.hand = "left";
  else delete document.documentElement.dataset.hand;
  window.dispatchEvent(new Event(SHOWN_HAND));
}
export function onShownHand(cb: () => void): () => void {
  window.addEventListener(SHOWN_HAND, cb);
  return () => window.removeEventListener(SHOWN_HAND, cb);
}
