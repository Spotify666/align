// Shared geometry for the 2D evidence viewer and the 3D replay.
import { buildScene, bodyCentre, type Scene } from "@/engine/scene";
import { J, JOINTS, type CaptureObservation, type Joint } from "@/engine/types";
import { th } from "@/engine/registry";

/**
 * How sure the tracker must be of a point to draw it. Below SEEN_MIN it wasn't seen and is not
 * drawn at all; between SEEN_MIN and SURE_MIN it is drawn faint and dotted; from SURE_MIN (the
 * engine's own cut-off, below which a point is not used in any measure) it is drawn solid.
 * Every picture of the body (evidence viewer, 3D, lesson, print) follows the same rule.
 */
export const SEEN_MIN = 0.2;
export const SURE_MIN = th("tracking.joint_min_conf");

/** The part of a picture (in shares of it) that holds the whole batter with room round them, at `shape` (width ÷ height). Null when too little of them was seen. */
export function batterCrop(body: CaptureObservation["body"][number] | undefined, media: { width: number; height: number }, shape: number): { x: number; y: number; w: number; h: number } | null {
  const pts = (body ?? []).filter((q) => !!q && q[2] >= 0.3) as Array<[number, number, number]>;
  if (pts.length < 6) return null;
  const aspect = media.width / Math.max(1, media.height);
  const xs = pts.map((q) => q[0]);
  const ys = pts.map((q) => q[1]);
  const wide = Math.max(...xs) - Math.min(...xs);
  const w = Math.max(((Math.max(...ys) - Math.min(...ys)) * 1.35 * shape) / aspect, wide * 1.3);
  const h = (w * aspect) / shape;
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2 - w / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 - h / 2, w, h };
}

export type V3 = [number, number, number];

export const BONES: Array<[Joint, Joint]> = [
  ["left_shoulder", "right_shoulder"],
  ["left_shoulder", "left_elbow"],
  ["left_elbow", "left_wrist"],
  ["right_shoulder", "right_elbow"],
  ["right_elbow", "right_wrist"],
  ["left_shoulder", "left_hip"],
  ["right_shoulder", "right_hip"],
  ["left_hip", "right_hip"],
  ["left_hip", "left_knee"],
  ["left_knee", "left_ankle"],
  ["right_hip", "right_knee"],
  ["right_knee", "right_ankle"],
  ["left_ankle", "left_heel"],
  ["left_heel", "left_foot"],
  ["left_ankle", "left_foot"],
  ["right_ankle", "right_heel"],
  ["right_heel", "right_foot"],
  ["right_ankle", "right_foot"],
];

export interface WorldFrames {
  scene: Scene;
  /** joints[frame][jointIndex] in metres: x = forward, y = up, z = lateral (off side). */
  joints: (V3 | null)[][];
  conf: number[][];
  depth: "measured" | "estimated" | "none";
  /** The axis that comes from a single-camera depth estimate (noisier), if any: 0 = forward, 2 = sideways. */
  estimatedAxis: 0 | 2 | null;
  bat: Array<[V3, V3] | null>;
  ball: (V3 | null)[];
  centre: (V3 | null)[];
  scaleNote: string | null;
}

export function worldFrames(obs: CaptureObservation): WorldFrames {
  const scene = buildScene(obs);
  const k = scene.unit === "stature" ? 1.75 : 1; // display scale for unscaled captures
  const depth: WorldFrames["depth"] = obs.body3d ? "measured" : obs.vizDepth ? "estimated" : "none";
  const lateral = (frame: number, j: number) => {
    if (obs.body3d) return obs.body3d[frame]?.[j]?.[2] ?? 0;
    if (obs.vizDepth) return obs.vizDepth[frame]?.[j] ?? 0;
    return 0;
  };
  const joints: (V3 | null)[][] = [];
  const conf: number[][] = [];
  const bat: WorldFrames["bat"] = [];
  const ball: WorldFrames["ball"] = [];
  const centre: WorldFrames["centre"] = [];

  // Filmed along the pitch, sideways is the image's own x axis (measured directly), and
  // forward comes from the depth estimate. Sideways is laid out so that, seen from the
  // default 3D camera (where the phone was), right in the video is right in 3D.
  const frontal = scene.plane === "frontal";
  const [x0] = scene.toImage({ f: 0, u: 0 });
  const [x1] = scene.toImage({ f: 1, u: 0 });
  const perX = Math.abs(x1 - x0) > 1e-9 ? 1 / Math.abs(x1 - x0) : 0; // scene units per image width
  const side = obs.camera.view === "front_on" ? -1 : 1;
  const hipXs = obs.body.flatMap((b) => [b[J.left_hip], b[J.right_hip]]).filter((p) => p && p[2] >= 0.5).map((p) => p![0]);
  const refX = hipXs.length ? hipXs.reduce((a, b) => a + b, 0) / hipXs.length : 0.5;
  const sideways = (x: number) => side * (x - refX) * perX * k;
  const sidewaysOf = (i: number, j: number) => {
    const p = obs.body[i]?.[j];
    return p ? sideways(p[0]) : 0;
  };
  const lat = (i: number, j: number) => (frontal ? sidewaysOf(i, j) : lateral(i, j));

  for (let i = 0; i < scene.n; i++) {
    joints.push(
      JOINTS.map((jn, j) => {
        const p = scene.getRaw(i, jn);
        return p ? [p.f * k, p.u * k, lat(i, j)] : null;
      }),
    );
    conf.push(JOINTS.map((jn) => obs.body[i]?.[J[jn]]?.[2] ?? 0));
    const h = scene.batHandle[i];
    const t = scene.batToe[i];
    if (frontal) {
      // Bat and ball points carry only image positions here: sideways and up are known,
      // forward is taken from the hands.
      const wr = [scene.getRaw(i, "left_wrist"), scene.getRaw(i, "right_wrist")].filter(Boolean);
      const handF = wr.length ? wr.reduce((s2, p) => s2 + p!.f, 0) / wr.length : 0;
      const hi = obs.bat.handle[i];
      const ti = obs.bat.toe[i];
      bat.push(h && t && hi && ti ? [[handF * k, h.u * k, sideways(hi[0])], [handF * k, t.u * k, sideways(ti[0])]] : null);
      const b = scene.ball[i];
      const bi = obs.ball.points[i];
      ball.push(b && bi ? [handF * k, b.u * k, sideways(bi[0])] : null);
    } else {
      const handLat = (lateral(i, J.left_wrist) + lateral(i, J.right_wrist)) / 2;
      bat.push(h && t ? [[h.f * k, h.u * k, handLat], [t.f * k, t.u * k, handLat]] : null);
      const b = scene.ball[i];
      ball.push(b ? [b.f * k, b.u * k, 0] : null);
    }
    const c = bodyCentre(scene, i);
    centre.push(c ? [c.f * k, c.u * k, (lat(i, J.left_hip) + lat(i, J.right_hip)) / 2] : null);
  }
  return {
    scene,
    joints,
    conf,
    depth,
    estimatedAxis: frontal ? 0 : depth === "estimated" ? 2 : null,
    bat,
    ball,
    centre,
    scaleNote: scene.unit === "stature" ? "No pitch scale: shown at an assumed 1.75 m height." : null,
  };
}

/** The moments of a shot in everyday words. The engine's own short labels stay in its stored results. */
export const EVENT_LABEL: Record<string, string> = {
  setup: "Set up",
  trigger: "First move",
  bounce: "Bounce",
  front_foot_plant: "Foot down",
  back_foot_commit: "Back foot",
  backswing_top: "Backlift",
  downswing_onset: "Downswing",
  contact: "Contact",
  follow_through: "Follow-through",
  recovery: "Recovery",
};

/** The same names inside a sentence the engine wrote about its moments ("Contact and Follow fall on the same frame…"). */
export const momentWords = (text: string): string =>
  text
    .replace(/\bTrigger\b/g, EVENT_LABEL.trigger!)
    .replace(/\bPlant\b/g, EVENT_LABEL.front_foot_plant!)
    .replace(/\bFollow\b(?!-)/g, EVENT_LABEL.follow_through!)
    .replace(/\bTop\b(?= (and|was|fall|timing)|$)/g, EVENT_LABEL.backswing_top!)
    .replace(/this marker/g, "this moment");

/** What the engine looked for to place a moment, in everyday words. */
const FOUND_BY: Record<string, string> = {
  "first analysed frame": "the start of the clip",
  "first foot speed above threshold": "the first move of a foot",
  "first foot movement that keeps going": "the first move of a foot that keeps going",
  "front ankle speed settles after forward stride": "the front foot stopping after its stride",
  "front foot stops moving in the picture": "the front foot stopping in the picture",
  "back ankle moves toward stumps": "the back foot moving toward the stumps",
  "back foot starts toward the stumps and keeps going": "the back foot moving toward the stumps",
  "ball vertical velocity reverses near ground": "the ball turning up off the ground",
  "marked by user": "your mark",
  "highest bat toe before contact": "the bat at its highest before contact",
  "highest hands (bat not tracked)": "the hands at their highest; the bat wasn't followed",
  "bat–ball proximity": "the bat and ball meeting",
  "ball deflection": "the ball changing direction",
  "estimated from the hands' downswing (bat and ball not seen)": "the hands coming down; the bat and ball weren't followed",
  "estimated from the lowest head position (bat and ball not seen)": "the head at its lowest; the bat and ball weren't followed",
  "set position: front foot, knee and shoulder all arrived (bat and ball not seen)": "the front foot, knee and shoulder all arriving; the bat and ball weren't followed",
  "bat low-point proxy (no ball)": "the bat at its lowest; the ball wasn't followed",
  "bat starts descending": "the bat starting down",
  "peak bat/hand height after contact": "the bat at its highest after contact",
  "bat speed settles": "the bat coming to rest",
  "end of clip": "the end of the clip",
};
export const foundBy = (method: string): string => FOUND_BY[method] ?? method.replace("–", " and ");

// ---------------------------------------------------------------------------
// Display smoothing for the 3D replay. Measurements never use this: the engine
// reads the raw tracks. Zero-phase, so nothing lags; gaps stay gaps.

function gaussSeries(xs: (V3 | null)[], sigma: number): (V3 | null)[] {
  if (sigma < 0.5) return xs;
  const r = Math.ceil(sigma * 2.5);
  const w = Array.from({ length: 2 * r + 1 }, (_, k) => Math.exp(-((k - r) ** 2) / (2 * sigma * sigma)));
  return xs.map((p, i) => {
    if (!p) return null;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let sw = 0;
    for (let k = -r; k <= r; k++) {
      const q = xs[i + k];
      if (!q) continue;
      const wk = w[k + r]!;
      sx += q[0] * wk;
      sy += q[1] * wk;
      sz += q[2] * wk;
      sw += wk;
    }
    return [sx / sw, sy / sw, sz / sw];
  });
}

/** Least-squares quadratic in time per axis; null when the fit is poor (not free flight). */
function fitFlight(idx: number[], pts: V3[]): V3[] | null {
  const n = idx.length;
  if (n < 4) return null;
  const t0 = idx[0]!;
  const ts = idx.map((i) => i - t0);
  let s1 = 0, s2 = 0, s3 = 0, s4 = 0;
  for (const t of ts) {
    s1 += t;
    s2 += t * t;
    s3 += t ** 3;
    s4 += t ** 4;
  }
  const A = [
    [n, s1, s2],
    [s1, s2, s3],
    [s2, s3, s4],
  ];
  const det3 = (m: number[][]) =>
    m[0]![0]! * (m[1]![1]! * m[2]![2]! - m[1]![2]! * m[2]![1]!) -
    m[0]![1]! * (m[1]![0]! * m[2]![2]! - m[1]![2]! * m[2]![0]!) +
    m[0]![2]! * (m[1]![0]! * m[2]![1]! - m[1]![1]! * m[2]![0]!);
  const D = det3(A);
  if (Math.abs(D) < 1e-9) return null;
  const coef = [0, 1, 2].map((axis) => {
    let b0 = 0, b1 = 0, b2 = 0;
    ts.forEach((t, k) => {
      const v = pts[k]![axis]!;
      b0 += v;
      b1 += v * t;
      b2 += v * t * t;
    });
    const b = [b0, b1, b2];
    return [0, 1, 2].map((c) => det3(A.map((row, r) => row.map((x, j) => (j === c ? b[r]! : x)))) / D);
  });
  const out = ts.map((t) => coef.map(([a, b, c]) => a! + b! * t + c! * t * t) as V3);
  const rms = Math.sqrt(out.reduce((s, p, k) => s + (p[0] - pts[k]![0]) ** 2 + (p[1] - pts[k]![1]) ** 2, 0) / n);
  return rms < 0.06 ? out : null;
}

/**
 * Ball: split the track at bounces, the bat contact and gaps (sharp turns in direction),
 * then fit each free-flight piece as a parabola. Corners stay sharp; noise goes.
 */
function smoothBall(ball: (V3 | null)[], fps: number): (V3 | null)[] {
  const light = gaussSeries(ball, 1.2);
  const k = Math.max(1, Math.round(0.02 * fps));
  const angle = ball.map((_, i) => {
    const a = light[i - k];
    const b = light[i];
    const c = light[i + k];
    if (!a || !b || !c) return 0;
    const u = [b[0] - a[0], b[1] - a[1]];
    const v = [c[0] - b[0], c[1] - b[1]];
    const nu = Math.hypot(u[0]!, u[1]!);
    const nv = Math.hypot(v[0]!, v[1]!);
    if (nu < 1e-4 || nv < 1e-4) return 0;
    return Math.acos(Math.max(-1, Math.min(1, (u[0]! * v[0]! + u[1]! * v[1]!) / (nu * nv))));
  });
  const isBreak = (i: number) => {
    if (angle[i]! < 0.6) return false;
    for (let j = i - k; j <= i + k; j++) if (j !== i && (angle[j] ?? 0) > angle[i]!) return false;
    return true;
  };
  const out: (V3 | null)[] = ball.map(() => null);
  let seg: number[] = [];
  const flush = () => {
    if (!seg.length) return;
    const pts = seg.map((i) => ball[i]!);
    const fit = fitFlight(seg, pts);
    const smoothed = fit ?? (gaussSeries(seg.map((i) => ball[i] ?? null), Math.max(0.8, 0.012 * fps)) as V3[]);
    seg.forEach((i, j) => {
      if (!out[i]) out[i] = smoothed[j]!;
    });
  };
  for (let i = 0; i < ball.length; i++) {
    if (!ball[i]) {
      if (seg.length && i - seg[seg.length - 1]! > 2) {
        flush();
        seg = [];
      }
      continue;
    }
    seg.push(i);
    if (isBreak(i)) {
      flush();
      seg = [i]; // the corner belongs to both pieces
    }
  }
  flush();
  return out;
}

/** A smoothed copy of the world frames for the 3D replay (≈35 ms on the body, 20 ms on the bat). */
/** Fill dropouts of at most `max` frames between two seen frames by straight lines (display only). */
function bridge(xs: (V3 | null)[], max: number): (V3 | null)[] {
  const out = [...xs];
  let last = -1;
  for (let i = 0; i < xs.length; i++) {
    if (!xs[i]) continue;
    const gap = i - last - 1;
    if (last >= 0 && gap > 0 && gap <= max) {
      const a = xs[last]!;
      const b = xs[i]!;
      for (let k = 1; k <= gap; k++) {
        const t = k / (gap + 1);
        out[last + k] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      }
    }
    last = i;
  }
  return out;
}

/** Smooth each axis by its own noise: measured image axes lightly, an estimated depth axis more. */
function smoothAxes(xs: (V3 | null)[], sigma: number, estimated: 0 | 2 | null, sigmaEst: number): (V3 | null)[] {
  const light = gaussSeries(xs, sigma);
  if (estimated === null) return light;
  const heavy = gaussSeries(xs, sigmaEst);
  return light.map((p, i) => {
    if (!p || !heavy[i]) return p;
    const q: V3 = [p[0], p[1], p[2]];
    q[estimated] = heavy[i]![estimated];
    return q;
  });
}

export function smoothWorld(w: WorldFrames, fps: number | null): WorldFrames {
  const f = fps && fps > 0 ? fps : 30;
  const body = Math.max(0.6, 0.035 * f);
  const est = Math.max(1, 0.1 * f); // single-camera depth jitters frame to frame
  const gap = Math.max(1, Math.round(0.1 * f)); // a blink of tracking shouldn't make limbs vanish
  const batS = Math.max(0.5, 0.02 * f);
  const nj = w.joints[0]?.length ?? 0;
  const joints: (V3 | null)[][] = w.joints.map(() => []);
  for (let j = 0; j < nj; j++) {
    const s = smoothAxes(bridge(w.joints.map((fr) => fr[j] ?? null), gap), body, w.estimatedAxis, est);
    s.forEach((p, i) => (joints[i]![j] = p));
  }
  const handle = gaussSeries(w.bat.map((b) => b?.[0] ?? null), batS);
  const toe = gaussSeries(w.bat.map((b) => b?.[1] ?? null), batS);
  return {
    ...w,
    joints,
    bat: w.bat.map((b, i) => (b && handle[i] && toe[i] ? [handle[i]!, toe[i]!] : null)),
    ball: smoothBall(w.ball, f),
    centre: smoothAxes(bridge(w.centre, gap), body, w.estimatedAxis, est),
  };
}

/**
 * The hand on a tracked bat, as the evidence viewer draws it (2026-11-20): from a tracked wrist to
 * the nearest point of the bat's handle, where a hand holds it. A pose tracker's wrist sits a hand's
 * length behind the grip, so without it the wrist reads as floating off the handle. Drawn only when
 * both the wrist and the bat were tracked and the wrist is within a hand and a half of the handle
 * (about 0.15 of the bat's length, from the handle mark to a third of the way down); otherwise
 * nothing, so a hand that isn't on the bat is never drawn on it. `sure` is false when the wrist or
 * the bat is below the sure confidence: the hand is drawn dotted. It joins two measured things and
 * adds no landmark: nothing reads it but the drawing.
 */
export function handOnBat(wrist: readonly [number, number, number] | null, handle: readonly [number, number, number] | null, toe: readonly [number, number, number] | null): { grip: [number, number]; sure: boolean } | null {
  if (!wrist || !handle || !toe || wrist[2] < SEEN_MIN || Math.min(handle[2], toe[2]) < SEEN_MIN) return null;
  const d = [toe[0] - handle[0], toe[1] - handle[1]];
  const L2 = d[0]! * d[0]! + d[1]! * d[1]!;
  if (L2 < 1e-9) return null;
  const s = Math.max(-0.08, Math.min(0.33, ((wrist[0] - handle[0]) * d[0]! + (wrist[1] - handle[1]) * d[1]!) / L2));
  const grip: [number, number] = [handle[0] + d[0]! * s, handle[1] + d[1]! * s];
  if (Math.hypot(wrist[0] - grip[0], wrist[1] - grip[1]) > HAND_REACH * Math.sqrt(L2)) return null;
  return { grip, sure: Math.min(wrist[2], handle[2], toe[2]) >= SURE_MIN };
}
/** How far a wrist may be from the handle and still be drawn holding it, as a share of the bat's length (a hand and a half). */
export const HAND_REACH = 0.15;
