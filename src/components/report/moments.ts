// The moments of a shot a report shows side by side or prints: the top of the backlift, the
// foot landing, contact (a photo's one position). Each clip's own events place them, so two
// clips are matched by phase of the shot, not by time.

import type { AnalysisPayload, CaptureObservation, EventType } from "@/engine/types";

/** The moments printed, in order: the top of the backlift, the foot landing, contact. */
const MOMENTS: Array<{ types: EventType[]; name: string }> = [
  { types: ["backswing_top", "trigger"], name: "Backlift" },
  { types: ["front_foot_plant", "back_foot_commit"], name: "Foot down" },
  { types: ["contact"], name: "Contact" },
];

export interface Moment {
  name: string;
  frame: number;
  /** Seconds from the start of the clip. */
  at: number;
  contact: boolean;
}

export function momentsOf(p: AnalysisPayload, obs: CaptureObservation): Moment[] {
  if (p.mode === "posture_screen") return [{ name: "Your position", frame: p.line?.referenceFrame ?? 0, at: 0, contact: true }];
  const t0 = obs.t[0] ?? 0;
  const seen = new Set<number>();
  const out: Moment[] = [];
  for (const m of MOMENTS) {
    const e = m.types.map((t) => p.events.find((x) => x.type === t)).find(Boolean);
    if (!e || seen.has(e.frame)) continue;
    seen.add(e.frame);
    out.push({ name: m.name, frame: e.frame, at: ((obs.t[e.frame] ?? t0) - t0) / 1000, contact: e.type === "contact" });
  }
  return out;
}

/** Two marks this close together (seconds) are the same moment. */
const SAME_S = 0.05;

/**
 * The frame of another clip that is at the same moment of the shot as `frame` of this one: that
 * clip's own backlift, foot landing or contact when this frame is one, else as long before or after
 * its contact. A photo is a position at contact.
 */
export function sameMoment(p: AnalysisPayload, obs: CaptureObservation, frame: number, other: { payload: AnalysisPayload; obs: CaptureObservation }): number {
  const seconds = (o: CaptureObservation, f: number) => (o.t[Math.max(0, Math.min(o.t.length - 1, f))] ?? 0) / 1000;
  const contactOf = (q: AnalysisPayload) => q.events.find((e) => e.type === "contact")?.frame ?? null;
  const last = other.obs.body.length - 1;
  const theirs = contactOf(other.payload) ?? Math.round(last / 2);
  if (p.mode === "posture_screen") return theirs;
  for (const { types } of [...MOMENTS].reverse()) {
    const mine = p.events.find((e) => types.includes(e.type) && Math.abs(seconds(obs, e.frame) - seconds(obs, frame)) <= SAME_S);
    const same = mine && types.map((t) => other.payload.events.find((e) => e.type === t)).find(Boolean);
    if (same) return same.frame;
  }
  const mine = contactOf(p);
  if (mine === null) return theirs;
  const at = seconds(other.obs, theirs) + seconds(obs, frame) - seconds(obs, mine);
  let best = 0;
  for (let i = 1; i <= last; i++) if (Math.abs(seconds(other.obs, i) - at) < Math.abs(seconds(other.obs, best) - at)) best = i;
  return best;
}
