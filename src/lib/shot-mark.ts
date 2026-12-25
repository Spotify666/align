// The one thing to fix, put on the picture: which part of the batter to ring, on which frame, and
// where it should go. The words say "get your head over your front foot"; the ring is round the head
// and the arrow ends over the front foot.
//
// The arrow is not a guess: it is worked out from the same places and the same range the check was
// read from, and ends a little inside that range. tests/shot-mark.test.ts moves the part by its
// arrow, reads the check again with the engine's own code, and it must come out right. A matter of
// timing or of speed has nowhere to go: a part that came late points to where it got to, too late;
// the rest are ringed and no more. Never read by the analysis.

import { frameSize, offSideSign } from "@/engine/alignment";
import { photoAsRead } from "@/engine/analyze";
import { angleAt, angleFromVertical, mean } from "@/engine/math";
import { buildScene, type Scene, type SemanticJoint } from "@/engine/scene";
import { fixOf, lastToArrive } from "@/engine/summary";
import type { AnalysisPayload, CaptureObservation, Metric } from "@/engine/types";

/** A place on the picture a ring can go round: a joint, the ball, or the middle of the bat's blade. */
export type Spot = SemanticJoint | "ball" | "bat";
/** On the picture, in body heights: to its right, and up. */
type Flat = readonly [right: number, up: number];

export interface ShotMark {
  metricId: string;
  /** The frame it is read from, and shown on. */
  frame: number;
  /** The ring goes round the middle of these. */
  at: readonly Spot[];
  /** Where the ringed part should go from there. Null: right already, or nothing to move. */
  move: Flat | null;
}

const HANDS = ["front_wrist", "back_wrist"] as const;
const HIPS = ["front_hip", "back_hip"] as const;
const SHOULDERS = ["front_shoulder", "back_shoulder"] as const;
const FRONT_FOOT = ["front_ankle", "front_foot"] as const;
const BACK_FOOT = ["back_ankle", "back_foot"] as const;

/** What each check is about. One that isn't here is about no part of the picture. */
const ABOUT: Record<string, readonly Spot[]> = {
  line_head: ["head"],
  line_shoulder: ["front_shoulder"],
  line_knee: ["front_knee"],
  line_held: ["front_shoulder"],
  sync_spread: ["front_shoulder"],
  set_late: ["front_shoulder"],
  decision_timing: FRONT_FOOT,
  stride_length: FRONT_FOOT,
  foot_spread: FRONT_FOOT,
  front_knee_flexion: ["front_knee"],
  back_knee_extension: ["back_knee"],
  weight_forward: HIPS,
  balance_over_feet: HIPS,
  head_speed_contact: ["head"],
  trunk_inclination: SHOULDERS,
  pelvis_thorax_separation: SHOULDERS,
  hands_ahead_of_knee: HANDS,
  contact_ahead_of_knee: ["ball"],
  bat_angle_contact: HANDS,
  bat_speed_contact: ["bat"],
  bat_pad_gap: ["bat"],
  ball_exit_speed: ["ball"],
  bfd_back_step: BACK_FOOT,
  bfd_feet_gap: FRONT_FOOT,
  bfd_head: ["head"],
  bfd_tall: ["head"],
  bfd_head_height: ["head"],
  bfd_elbow: ["front_elbow"],
  bfd_hands_eyes: HANDS,
  bfd_dead_bat: HANDS,
  bfd_back_first: BACK_FOOT,
  bfd_set_late: ["head"],
};
const ARRIVES: Record<string, readonly SemanticJoint[]> = { foot: FRONT_FOOT, knee: ["front_knee"], shoulder: ["front_shoulder"], head: ["head"], front_foot: FRONT_FOOT, back_foot: BACK_FOOT };

/** How far inside its range an arrow ends (its middle, when the range is narrower): body heights, degrees, and shares of the way between the feet. */
const INSIDE = { distance: 0.06, degrees: 8, share: 0.1 } as const;
/** An arrow shorter than this (body heights) says nothing. */
const SHORTEST = 0.02;

/** Where a value should go: into its range. */
function aim(value: number, range: { lo: number; hi: number }, inside: number): number {
  const deep = Math.min(inside, (range.hi - range.lo) / 2);
  return value < range.lo ? range.lo + deep : value > range.hi ? range.hi - deep : value;
}

/** The frame a check was read from, when it names one. */
const namedFrame = (m: Pick<Metric, "evidenceIds">): number | null => {
  const fs = m.evidenceIds.flatMap((id) => /^frame_(\d+)$/.exec(id)?.[1] ?? []).map(Number);
  return fs.length ? Math.round(fs.reduce((a, b) => a + b, 0) / fs.length) : null;
};
const keyFrame = (p: AnalysisPayload) => p.line?.referenceFrame ?? p.back_foot?.referenceFrame ?? p.events.find((e) => e.type === "contact")?.frame ?? 0;

export function markOf(p: AnalysisPayload, obs: CaptureObservation, metricId: string): ShotMark | null {
  const about = ABOUT[metricId];
  const m = p.metrics.find((x) => x.id === metricId) ?? p.observations?.find((x) => x.id === metricId);
  if (!about || !m || m.status === "not_measured" || typeof m.value !== "number") return null;
  const mark = { metricId, frame: Math.max(0, Math.min(obs.body.length - 1, namedFrame(m) ?? keyFrame(p))), at: about, move: null };
  if (m.inRange !== false || !m.range) return mark;
  // One photo of a set is read on its own, as the analysis did.
  const photo = obs.media.kind === "photo";
  const seen = photo ? photoAsRead(obs, mark.frame) : obs;
  const found = arrow(p, seen, buildScene(seen), m, photo ? 0 : mark.frame);
  if (!found) return mark;
  const move = found.move && Math.hypot(...found.move) >= SHORTEST ? found.move : null;
  return { ...mark, ...found, ...(photo ? { frame: mark.frame } : {}), move };
}

/** The mark on the one thing to fix, or null when there is nothing to fix or nowhere to put it. */
export function fixMark(p: AnalysisPayload, obs: CaptureObservation): ShotMark | null {
  const m = fixOf(p);
  return m && markOf(p, obs, m.id);
}

function arrow(p: AnalysisPayload, obs: CaptureObservation, scene: Scene, m: Metric, frame: number): Partial<ShotMark> | null {
  const value = m.value as number;
  const range = m.range!;
  const own = scene.cameraMoving ? frameSize(scene, frame) : NaN;
  const S = Number.isFinite(own) && own > 0 ? own : scene.stature;
  const frontal = scene.plane === "frontal";
  // Which way on the picture a check's own "forward" goes: toward the bowler side-on; toward the off side from either end.
  const forward = frontal ? offSideSign(scene, obs.camera.view, obs.athlete.handedness).sign : obs.camera.bowlerSide === "left" ? -1 : 1;
  /** A joint, steadied over the frames round it: right on the picture, and up, in body heights. */
  const place = (joint: SemanticJoint, at = frame): Flat | null => {
    const side = frontal ? 1 : forward;
    const ps = [at - 1, at, at + 1].flatMap((i) => {
      const q = i >= 0 && i < scene.n ? scene.inPicture(i, joint) : null;
      return q ? [q] : [];
    });
    return ps.length ? [(side * mean(ps.map((q) => q[0]))) / S, mean(ps.map((q) => q[1])) / S] : null;
  };
  const middle = (joints: readonly SemanticJoint[], at = frame): Flat | null => {
    const ps = joints.map((j) => place(j, at)).filter((q): q is Flat => !!q);
    return ps.length ? [mean(ps.map((q) => q[0])), mean(ps.map((q) => q[1]))] : null;
  };
  const along = (by: number): Partial<ShotMark> => ({ move: [forward * by, 0] });
  const toRange = (inside: number = INSIDE.distance) => aim(value, range, inside) - value;
  /** A part that got there late, on the frame it should already have been there: the arrow goes to where it got to. */
  const late = (part: string | null, arrived: number | null | undefined, due: number | null | undefined): Partial<ShotMark> | null => {
    const at = part ? ARRIVES[part] : undefined;
    if (!at) return null;
    const [now, then] = due == null || arrived == null ? [null, null] : [middle(at, due), middle(at, arrived)];
    return { at, ...(due != null ? { frame: due } : {}), move: now && then ? [then[0] - now[0], then[1] - now[1]] : null };
  };

  switch (m.id) {
    case "line_head":
    case "line_shoulder":
    case "line_knee":
    case "stride_length":
    case "foot_spread":
    case "hands_ahead_of_knee":
    case "bfd_feet_gap":
    case "bfd_head":
    case "bfd_hands_eyes":
      return along(toRange());
    case "contact_ahead_of_knee":
      return { ...along(toRange()), at: scene.ball[frame] ? ["ball"] : ["bat"] };
    // How far the back foot went back: + is toward the stumps.
    case "bfd_back_step":
      return along(-toRange());
    case "bfd_head_height":
    case "bfd_elbow":
      return { move: [0, toRange()] };
    // How far the head dropped: + is lower.
    case "bfd_tall":
      return { move: [0, -toRange()] };
    case "line_held": {
      // Where the shape was furthest from the line between the foot landing and the ball.
      const l = p.line;
      if (!l) return null;
      const landed = l.arrivals?.foot.frame ?? null;
      if (landed !== null && landed > l.referenceFrame) return late("foot", landed, l.referenceFrame);
      const parts = (["head", "shoulder", "knee"] as const).filter((k) => !(k === "head" && l.sideUnclear));
      let worst: { part: (typeof parts)[number]; frame: number; by: number } | null = null;
      for (let i = Math.max(l.trace.from, landed ?? l.trace.from); i <= l.referenceFrame; i++)
        for (const part of parts) {
          const v = l.trace[part][i - l.trace.from];
          if (typeof v !== "number") continue;
          const [lo, hi] = l.bands[part];
          const off = Math.max(lo - v, v - hi);
          if (off > 0 && (!worst || off > Math.abs(worst.by))) worst = { part, frame: i, by: off };
        }
      if (!worst) return null;
      const v = l.trace[worst.part][worst.frame - l.trace.from] as number;
      const [lo, hi] = l.bands[worst.part];
      return { ...along(aim(v, { lo, hi }, INSIDE.distance) - v), at: ARRIVES[worst.part]!, frame: worst.frame };
    }
    case "sync_spread":
    case "set_late": {
      const a = p.line?.arrivals;
      const last = lastToArrive(p);
      if (!a || !last) return null;
      // Together: when the foot landed (or, for a foot that landed last, when the others were there). Ready: before the ball.
      const others = (["foot", "knee", "shoulder"] as const).filter((k) => k !== last).flatMap((k) => a[k].frame ?? []);
      const due = m.id === "set_late" ? p.line!.referenceFrame : last !== "foot" && a.foot.frame !== null ? a.foot.frame : Math.max(...others);
      return late(last, a[last].frame, due);
    }
    case "bfd_back_first": {
      const a = p.back_foot?.arrivals;
      if (!a) return null;
      // Low: the front foot went first, so the back foot was late. High: the front foot was slow to follow it.
      return value < range.lo ? late("back_foot", a.back_foot.frame, a.front_foot.frame) : late("front_foot", a.front_foot.frame, a.back_foot.frame);
    }
    case "bfd_set_late": {
      const a = p.back_foot?.arrivals;
      const timed = a ? (["back_foot", "front_foot", "head"] as const).filter((k) => a[k].frame !== null) : [];
      if (!a || !timed.length) return null;
      const last = timed.reduce((x, y) => (a[y].frame! > a[x].frame! ? y : x));
      return late(last, a[last].frame, p.back_foot!.referenceFrame);
    }
    case "front_knee_flexion":
    case "back_knee_extension": {
      const side = m.id === "front_knee_flexion" ? "front" : "back";
      const [hip, knee, ankle] = [place(`${side}_hip`), place(`${side}_knee`), place(`${side}_ankle`)];
      return hip && knee && ankle ? { move: bend(hip, knee, ankle, aim(value, range, INSIDE.degrees), forward) } : null;
    }
    case "trunk_inclination": {
      const [hips, shoulders] = [middle(HIPS), middle(SHOULDERS)];
      if (!hips || !shoulders) return null;
      const long = Math.hypot(shoulders[0] - hips[0], shoulders[1] - hips[1]);
      const to = (aim(value, range, INSIDE.degrees) * Math.PI) / 180;
      return { move: [hips[0] + forward * long * Math.sin(to) - shoulders[0], hips[1] + long * Math.cos(to) - shoulders[1]] };
    }
    case "weight_forward": {
      const [front, back, hips, shoulders] = [place("front_ankle"), place("back_ankle"), middle(HIPS), middle(SHOULDERS)];
      if (!front || !back || !hips || !shoulders) return null;
      // Where the middle of the body is between the feet, from its own place: the stored share stops just past them.
      const apart = front[0] - back[0];
      const share = (0.6 * hips[0] + 0.4 * shoulders[0] - back[0]) / apart;
      return { move: [(aim(share, range, INSIDE.share) - share) * apart, 0] };
    }
    case "balance_over_feet": {
      const feet = (["front_heel", "front_foot", "front_ankle", "back_heel", "back_foot", "back_ankle"] as const).flatMap((j) => place(j)?.[0] ?? []);
      const body = middle([...HIPS, ...SHOULDERS]);
      if (!feet.length || !body) return null;
      // Back over the feet, from whichever side the body went out of them.
      const side = body[0] > (Math.min(...feet) + Math.max(...feet)) / 2 ? -1 : 1;
      return { move: [side * (value - range.hi + INSIDE.distance), 0] };
    }
    case "bat_angle_contact": {
      const [h, t] = [scene.batHandle[frame], scene.batToe[frame]];
      if (frontal || !h || !t) return null;
      // The hands lead the bat's toe, tilting it over the ball: they move round the toe, which stays by the ball.
      const long = Math.hypot(h.f - t.f, h.u - t.u) / S;
      const to = (aim(angleFromVertical([h.f, h.u], [t.f, t.u]), range, INSIDE.degrees) * Math.PI) / 180;
      return { move: [forward * (long * Math.sin(to) - (h.f - t.f) / S), long * Math.cos(to) - (h.u - t.u) / S] };
    }
    default:
      return null;
  }
}

/** The way a knee goes, square to its leg, for the leg to bend to `to` degrees with the hip and the ankle where they are. */
function bend(hip: Flat, knee: Flat, ankle: Flat, to: number, forward: number): Flat | null {
  const [lx, ly] = [hip[0] - ankle[0], hip[1] - ankle[1]];
  const long = Math.hypot(lx, ly);
  if (long < 1e-3) return null;
  // How far up its leg the knee is: about half way, wherever it was tracked.
  const up = Math.min(0.65, Math.max(0.35, ((knee[0] - ankle[0]) * lx + (knee[1] - ankle[1]) * ly) / long ** 2));
  const level: Flat = [ankle[0] + lx * up, ankle[1] + ly * up];
  const out: Flat = [ly / long, -lx / long]; // square to the leg
  const now = (knee[0] - level[0]) * out[0] + (knee[1] - level[1]) * out[1];
  // A knee bends one way: the way it is bent already, or, on a straight leg, toward the bowler.
  const side = Math.abs(now) > 0.01 ? Math.sign(now) : Math.sign(out[0] * forward) || 1;
  // The further out the knee, the more the leg bends.
  let [near, far] = [0, long];
  for (let i = 0; i < 40; i++) {
    const h = (near + far) / 2;
    const at: Flat = [level[0] + out[0] * side * h, level[1] + out[1] * side * h];
    if (angleAt([...hip], [...at], [...ankle]) > to) near = h;
    else far = h;
  }
  return [level[0] + out[0] * side * near - knee[0], level[1] + out[1] * side * near - knee[1]];
}
