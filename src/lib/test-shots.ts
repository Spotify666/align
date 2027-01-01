// Was Aline right? The batter says which shot it really was; this keeps score, and packs the shots
// they answered into one file to hand over: body points and answers, never a video, a picture, a
// name or a day. An answer never changes a result, and the analysis never reads one.
// What the file is for: scripts/eval/test-shots.probe.ts runs every shot in it through the engine
// as it is now, so a change can be held to what real batters said.

import { SHOT_CLASSES, type AnalysisPayload, type CaptureObservation, type ShotClass } from "@/engine/types";
import { decodeTracks, encodeTracks } from "@/engine/tracks-codec";
import type { StoredAnalysis } from "./store";

export type Played = Exclude<ShotClass, "unknown"> | "other";
/** The shots offered when Aline's answer isn't the right one. */
export const PLAYED: ReadonlyArray<{ id: Played; label: string }> = [
  { id: "front_foot_defence", label: "Front-foot defence" },
  { id: "back_foot_defence", label: "Back-foot defence" },
  { id: "front_foot_drive", label: "Drive" },
  { id: "cut", label: "Cut" },
  { id: "pull", label: "Pull" },
  { id: "other", label: "Something else" },
];
const WORDS: Record<Played, string> = {
  front_foot_defence: "a front-foot defence", back_foot_defence: "a back-foot defence", front_foot_drive: "a drive", cut: "a cut", pull: "a pull",
  hook: "a hook", sweep: "a sweep", leave: "a leave", other: "something else",
};
export const playedWords = (p: Played) => WORDS[p];

/** The shot this result says was played, or null when it couldn't tell. */
export function saidShot(p: Pick<AnalysisPayload, "analysis_status" | "requested_shot" | "observed_shot">): Played | null {
  if (p.analysis_status === "valid") return p.requested_shot ?? "front_foot_defence";
  const seen = p.analysis_status === "invalid_for_requested_analysis" ? p.observed_shot?.label : null;
  return seen && seen !== "unknown" ? seen : null;
}

export type Score = "right" | "wrong" | "unsure";
export function scoreOf(p: Parameters<typeof saidShot>[0], played: Played): Score {
  const said = saidShot(p);
  return said === null ? "unsure" : said === played ? "right" : "wrong";
}

/** The batter said it was another shot than the one it was confirmed as: it isn't one of their defences. */
export const deniedBy = (a: Pick<StoredAnalysis, "payload" | "played">) => !!a.played && scoreOf(a.payload, a.played) === "wrong";

export function tally(all: readonly Pick<StoredAnalysis, "payload" | "played">[]): Record<Score, number> & { answered: number } {
  const t = { right: 0, wrong: 0, unsure: 0, answered: 0 };
  for (const a of all) {
    if (!a.played) continue;
    t[scoreOf(a.payload, a.played)]++;
    t.answered++;
  }
  return t;
}

export const TEST_SHOTS = "aline.test-shots/1" as const;
export interface TestShot {
  played: Played;
  /** What Aline answered at the time. */
  said: Played | null;
  reason: string;
  engine: string;
  /** The shot the batter named before the check, or null when they left it to Aline. */
  named: boolean;
  tracks: string;
}
export interface TestShots { schema: typeof TEST_SHOTS; shots: TestShot[] }

const toText = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
};
const toBytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** Nothing in it says who or when: no id, no name, no height. */
function unnamed(obs: CaptureObservation, n: number): CaptureObservation {
  const { label: _label, ...rest } = obs;
  void _label;
  return { ...rest, id: `test-${n}`, athlete: { ...obs.athlete, heightCm: null } };
}

export async function packTestShots(all: ReadonlyArray<{ shot: StoredAnalysis; tracks: Uint8Array }>): Promise<string> {
  const shots: TestShot[] = [];
  for (const { shot, tracks } of all) {
    if (!shot.played) continue;
    const obs = unnamed(await decodeTracks(tracks), shots.length + 1);
    shots.push({
      played: shot.played,
      said: saidShot(shot.payload),
      reason: shot.payload.status_reason,
      engine: shot.payload.versions.engine,
      named: !!shot.session?.intended,
      tracks: toText(await encodeTracks(obs)),
    });
  }
  return JSON.stringify({ schema: TEST_SHOTS, shots } satisfies TestShots);
}

/** Reads the file back; anything else is refused. */
export async function readTestShots(text: string): Promise<Array<Omit<TestShot, "tracks"> & { obs: CaptureObservation }>> {
  const f = JSON.parse(text) as Partial<TestShots>;
  const known = (s: unknown) => s === "other" || (s !== "unknown" && (SHOT_CLASSES as readonly unknown[]).includes(s));
  if (f.schema !== TEST_SHOTS || !Array.isArray(f.shots)) throw new Error("Not a file of test shots");
  return Promise.all(
    f.shots.map(async ({ tracks, ...s }) => {
      if (!known(s.played)) throw new Error("Not a shot Aline knows");
      return { ...s, obs: await decodeTracks(toBytes(tracks)) };
    }),
  );
}
