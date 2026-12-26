// Deterministic synthetic delivery generator for fixtures and the sample report.
// Everything produced here is DEMO DATA: plausible kinematics authored from coaching
// descriptions, rendered through a simulated side-on camera with seeded noise.
// It exists to exercise every engine path, not to stand in for real athletes.

import { clamp, gaussian, rng } from "../math";
import { between, holdThrough, reachFor, type Hold, type Seen, type Trust } from "../hold";
import type { Pose } from "../pose-model";
import { GRIP, type V3 as Vec } from "../rig";
import type { SemanticJoint } from "../scene";
import { JOINTS, type CameraPoint, type CaptureObservation, type ImgPoint, type Joint, type TrackSource, type WorldPoint } from "../types";

type V3 = [number, number, number]; // forward (toward bowler), up, lateral (+ = off side), metres
type Key<T> = Array<[t: number, v: T]>;

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => {
  const n = norm(a) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};

/**
 * Shape-preserving cubic (PCHIP, Fritsch–Butland): eases into and out of every key and never
 * overshoots it, so a held position stays held and a movement starts and stops the way a
 * person's does. Demonstration scripts use it (`smooth: "pchip"`).
 */
function pchip(keys: Key<number>, t: number): number {
  if (t <= keys[0]![0]) return keys[0]![1];
  const last = keys[keys.length - 1]!;
  if (t >= last[0]) return last[1];
  let i = 0;
  while (keys[i + 1]![0] < t) i++;
  const h = (k: number) => keys[k + 1]![0] - keys[k]![0];
  const d = (k: number) => (keys[k + 1]![1] - keys[k]![1]) / h(k);
  // Tangent at key k: zero at the ends and at turning points, else a weighted harmonic mean.
  const m = (k: number) => {
    if (k <= 0 || k >= keys.length - 1) return 0;
    const d0 = d(k - 1);
    const d1 = d(k);
    if (d0 * d1 <= 0) return 0;
    const w1 = 2 * h(k) + h(k - 1);
    const w2 = h(k) + 2 * h(k - 1);
    return (w1 + w2) / (w1 / d0 + w2 / d1);
  };
  const [t0, p0] = keys[i]!;
  const p1 = keys[i + 1]![1];
  const hh = h(i);
  const s = (t - t0) / hh;
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * hh * m(i) + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * hh * m(i + 1);
}

/** Non-uniform Catmull–Rom (cubic Hermite with finite-difference tangents); PCHIP when `smooth`. */
function interp(keys: Key<number>, t: number, smooth = false): number {
  if (smooth) return pchip(keys, t);
  if (t <= keys[0]![0]) return keys[0]![1];
  const last = keys[keys.length - 1]!;
  if (t >= last[0]) return last[1];
  let i = 0;
  while (keys[i + 1]![0] < t) i++;
  const [t0, p0] = keys[i]!;
  const [t1, p1] = keys[i + 1]!;
  const tangent = (k: number) => {
    const prev = keys[k - 1];
    const next = keys[k + 1];
    if (!prev || !next) return 0;
    return (next[1] - prev[1]) / (next[0] - prev[0]);
  };
  const h = t1 - t0;
  const s = (t - t0) / h;
  const m0 = tangent(i) * h;
  const m1 = tangent(i + 1) * h;
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * m1;
}

function interpV(keys: Key<V3>, t: number, smooth = false): V3 {
  return [0, 1, 2].map((k) => interp(keys.map(([tt, v]) => [tt, v[k]!] as [number, number]), t, smooth)) as unknown as V3;
}

/** Two-bone IK: joint position between root and end, bending toward `pole`. */
function ik(root: V3, end: V3, a: number, b: number, pole: V3): V3 {
  const span = sub(end, root);
  const d = clamp(norm(span), Math.abs(a - b) + 1e-4, a + b - 1e-4);
  const dir = unit(span);
  const x = (a * a - b * b + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(a * a - x * x, 0));
  const perp = unit(sub(pole, mul(dir, dot(pole, dir))));
  return add(add(root, mul(dir, x)), mul(perp, h));
}

export interface BallScript {
  releaseT: number;
  speed: number; // m/s along the pitch
  bounceF: number; // metres from batter's stumps
  contactF: number;
  contactU: number;
  lateral: number;
  exit: V3; // m/s after contact
  visible: boolean;
}

export interface ShotScript {
  frontAnkle: Key<V3>;
  backAnkle: Key<V3>;
  hipC: Key<V3>;
  lean: Key<number>; // degrees toward bowler
  sideLean: Key<number>; // degrees toward off side
  shoulderYaw: Key<number>; // degrees, chest opening
  hipYaw: Key<number>;
  headFwd: Key<number>; // metres, extra head offset toward bowler
  /** Hands keyframes; the contact keyframe is overridden to put the sweet spot on the ball. */
  hands: Key<V3>;
  batDir: Key<V3>;
  backKneeDrop?: Key<number>;
  /** Back heel lifting off the ground as the weight goes forward (metres), the foot pivoting on its toes. Demonstrations only. */
  backHeelLift?: Key<number>;
  /**
   * Which way each elbow bends (a direction it is pulled toward; metres, as positions), for
   * the top-hand (front) and bottom-hand (back) arm. Demonstrations only; otherwise both bend
   * down and out.
   */
  frontElbowPole?: Key<V3>;
  backElbowPole?: Key<V3>;
  /** "pchip": shape-preserving interpolation between keys (demonstrations); otherwise Catmull–Rom. */
  smooth?: "pchip";
  /**
   * "held": both hands hold one bat as a person's can (demonstrations). `hands` and `batDir` then say where the
   * handle is and how the bat leans as seen from the side, and `batFace` which way its face looks; the hands' last number
   * is about how far out in front of the chest they are, and exactly how far, and both arms, come from the hold every
   * figure is given (src/engine/hold.ts).
   * Without it (older scripts) the wrist marks sit on the handle line and each elbow is fitted
   * afterwards, so an arm folds or stretches wherever the scripted hands are out of its reach.
   */
  grip?: "held";
  /** The way the bat's face looks (demonstrations). */
  batFace?: Key<V3>;
  /**
   * A person's own movement in place of the scripted body (demonstrations): every joint by role and the bat at a time, in
   * body heights on the pitch's axes. The rest of the script then only gives the ball.
   */
  played?: (t: number) => Pose;
  ball: BallScript;
}

export interface GenerateOptions {
  id: string;
  label: string;
  seed: number;
  fps: number;
  durationS: number;
  statureM: number;
  handedness: "right" | "left";
  script: ShotScript;
  tier?: CaptureObservation["tier"];
  photoAtContact?: boolean;
  withBat?: boolean;
  withBall?: boolean;
  include3d?: boolean;
  noise?: number; // normalised image units
  /** Extra jitter on the bottom hand (normalised image units): often hidden behind the bat, real trackers jitter it most. */
  handNoise?: number;
  occlusion?: { fromT: number; toT: number; joints: Joint[]; dropBat?: boolean; dropBall?: boolean };
  maxPeople?: number;
  marks?: { bounce?: boolean; contact?: boolean };
  batSource?: TrackSource;
  /**
   * Camera placement. "front_on": portrait phone zoomed in from behind the bowler's
   * stumps, looking down the pitch; the observation then carries a noisy monocular 3D
   * estimate (like MediaPipe world landmarks) and no pitch calibration.
   */
  view?: "side_on" | "front_on" | "behind";
  /**
   * Called with each frame's truth (world metres, anatomical joint names, the bat's handle mark
   * and toe) before any noise or projection: for checking the generated movement itself
   * (`gripReport`). Changes nothing generated.
   */
  onFrame?: (t: number, world: Record<Joint, V3>, bat: { handle: V3; toe: V3 }, ball: V3 | null, contactT: number) => void;
}

const CAMERA = { depth: 7.2, centreF: 2.9, height: 1.0, viewWidthM: 8.4 };
const ASPECT = 16 / 9;
const BAT_LEN = 0.86;
/** Moments a second a demonstration's hold is worked out at; between them it is played from one to the next. */
const HOLDS_PER_S = 60;
/** A script is followed closely as seen from the side; how far out the hands are is left to the arms. */
const SCRIPTED: Trust = { sight: [0, 0, 1], deep: 9, handle: 0.8, lean: 2.5, face: 20, arms: 40 };
const SWEET = 0.7;
const G = 9.81;

/** Side-on pinhole camera on the off side, looking across the pitch. */
function project(p: V3): [number, number] {
  const fx = (ASPECT / CAMERA.viewWidthM) * CAMERA.depth;
  const depth = CAMERA.depth - p[2];
  const xu = ASPECT / 2 + (fx * (p[0] - CAMERA.centreF)) / depth;
  const yu = 0.5 - (fx * (p[1] - CAMERA.height)) / depth;
  return [xu / ASPECT, yu];
}

/** Front-on camera: behind the bowler's stumps, portrait, zoomed so the batter fills about half the frame. */
const FRONT = { f: 24, height: 1.0, viewHeightM: 3.6, aspect: 9 / 16 };
function projectFront(p: V3): [number, number] {
  const depth = FRONT.f - p[0];
  const k = (FRONT.f - 0.5) / FRONT.viewHeightM;
  const xu = FRONT.aspect / 2 + (k * -p[2]) / depth;
  const yu = 0.5 - (k * (p[1] - FRONT.height)) / depth;
  return [xu / FRONT.aspect, yu];
}

/** Behind the batter: on the pitch line beyond the keeper, looking toward the bowler. */
const BEHIND = { f: -7, height: 1.2, viewHeightM: 3.4, aspect: 9 / 16 };
function projectBehind(p: V3): [number, number] {
  const depth = p[0] - BEHIND.f;
  const k = (0.5 - BEHIND.f) / BEHIND.viewHeightM;
  const xu = BEHIND.aspect / 2 + (k * p[2]) / depth;
  const yu = 0.5 - (k * (p[1] - BEHIND.height)) / depth;
  return [xu / BEHIND.aspect, yu];
}

/**
 * The generator's side-on and bowler's-end cameras as calibrated pinhole matrices (3 × 4, row by
 * row): world metres (forward, up, across) to image pixels (1920 × 1080 side-on, 1080 × 1920 from
 * the bowler's end). The same projections as `project` and `projectFront`, written so a motion fit
 * can triangulate the two views of one generated ball (src/lib/motion). Read by no analysis.
 */
export const FIXTURE_CAMERAS = (() => {
  const fx = (ASPECT / CAMERA.viewWidthM) * CAMERA.depth;
  const k = (FRONT.f - 0.5) / FRONT.viewHeightM;
  return {
    side_on: {
      width: 1920,
      height: 1080,
      P: [1080 * fx, 0, -960, 960 * CAMERA.depth - 1080 * fx * CAMERA.centreF, 0, -1080 * fx, -540, 540 * CAMERA.depth + 1080 * fx * CAMERA.height, 0, 0, -1, CAMERA.depth],
    },
    front_on: {
      width: 1080,
      height: 1920,
      P: [-540, 0, -1920 * k, 540 * FRONT.f, -960, -1920 * k, 0, 960 * FRONT.f + 1920 * k * FRONT.height, -1, 0, 0, FRONT.f],
    },
  } as const;
})();

export const FIXTURE_CALIBRATION = (() => {
  const fx = (ASPECT / CAMERA.viewWidthM) * CAMERA.depth;
  const [sx, gy] = project([0, 0, 0]);
  return { metresPerUnit: CAMERA.depth / fx, stumpsX: sx, groundY: gy };
})();

function ballAt(b: BallScript, t: number, contactT: number, contactP: V3): V3 | null {
  if (t < b.releaseT) return null;
  if (t <= contactT) {
    // Pre-contact: straight line in plan, parabola down to bounce, then rebound.
    const releaseF = 18.5;
    const releaseU = 2.1;
    const tb = b.releaseT + (releaseF - b.bounceF) / b.speed;
    if (t <= tb) {
      const s = (t - b.releaseT) / (tb - b.releaseT);
      const f = releaseF + (b.bounceF - releaseF) * s;
      const T = tb - b.releaseT;
      const vu0 = (0 - releaseU + 0.5 * G * T * T) / T;
      const tt = t - b.releaseT;
      return [f, releaseU + vu0 * tt - 0.5 * G * tt * tt, b.lateral];
    }
    // Post-bounce path solved to arrive exactly at the contact point.
    const T2 = contactT - tb;
    const tt = t - tb;
    const vu = (contactP[1] + 0.5 * G * T2 * T2) / T2;
    const f = b.bounceF + ((contactP[0] - b.bounceF) * tt) / T2;
    return [f, vu * tt - 0.5 * G * tt * tt, b.lateral + ((contactP[2] - b.lateral) * tt) / T2];
  }
  // Post-contact: ballistic flight with damped ground bounces (restitution 0.45).
  let tt = t - contactT;
  let p0: V3 = [...contactP];
  let v: V3 = [...b.exit];
  for (let hop = 0; hop < 8; hop++) {
    const disc = v[1] * v[1] + 2 * G * Math.max(0, p0[1] - 0.036);
    const tGround = (v[1] + Math.sqrt(disc)) / G;
    if (tt <= tGround || !Number.isFinite(tGround)) break;
    p0 = [p0[0] + v[0] * tGround, 0.036, p0[2] + v[2] * tGround];
    v = [v[0] * 0.8, Math.abs(v[1] - G * tGround) * 0.45, v[2] * 0.8];
    tt -= tGround;
  }
  return [p0[0] + v[0] * tt, Math.max(0.036, p0[1] + v[1] * tt - 0.5 * G * tt * tt), p0[2] + v[2] * tt];
}

/** A demonstration's hands and arms at any time (metres): its script's hands held as a person can (src/engine/hold.ts). */
function heldThrough(
  s: ShotScript, stand: (t: number) => { hip: V3; fSh: V3; bSh: V3; hd: V3; bd: V3 }, H: number,
  seg: { upperArm: number; forearm: number }, [from, to]: readonly [number, number], sm: boolean,
) {
  const [up, down] = [(v: V3) => mul(v, 1 / H), (v: Vec) => mul([v[0], v[1], v[2]], H)];
  const bones = { front: [seg.upperArm / H, seg.forearm / H], back: [seg.upperArm / H, seg.forearm / H] } as const;
  const body = (t: number) => {
    const b = stand(t);
    return { ...b, hd: add(b.hd, [0, 0, (b.fSh[2] + b.bSh[2]) / 2]), shoulders: { front: up(b.fSh), back: up(b.bSh) } };
  };
  const seen = (t: number): Seen => {
    const b = body(t);
    const elbow = (sh: V3, pole: Key<V3> | undefined, else_: V3) => up(ik(sh, b.hd, seg.upperArm, seg.forearm, pole ? interpV(pole, t, sm) : else_));
    return {
      shoulders: b.shoulders, hips: up(b.hip), bones,
      elbows: { front: elbow(b.fSh, s.frontElbowPole, [0.2, -1, 0.6]), back: elbow(b.bSh, s.backElbowPole, [-0.3, -1, 0.5]) },
      wrists: { front: up(b.hd), back: up(add(b.hd, mul(b.bd, 0.09))) },
      bat: { handle: add(up(b.hd), mul(b.bd, GRIP.top)), dir: b.bd, face: s.batFace ? interpV(s.batFace, t, sm) : null },
    };
  };
  const times = Array.from({ length: Math.max(1, Math.ceil((to - from) * HOLDS_PER_S - 1e-6) + 1) }, (_, i) => from + i / HOLDS_PER_S);
  const holds: Hold[] = holdThrough(times.map(seen), times, SCRIPTED);
  return (t: number) => {
    const at = clamp((t - from) * HOLDS_PER_S, 0, holds.length - 1);
    const i = Math.min(Math.floor(at), Math.max(0, holds.length - 2));
    const h = holds.length > 1 ? between(holds[i]!, holds[i + 1]!, at - i) : holds[0]!;
    const { arms } = reachFor(h, body(t).shoulders, bones);
    const bd: V3 = [h.dir[0], h.dir[1], h.dir[2]];
    return { hd: sub(down(h.handle), mul(bd, GRIP.top * H)), bd, fWrist: down(arms.front.wrist), fElbow: down(arms.front.elbow), bWrist: down(arms.back.wrist), bElbow: down(arms.back.elbow) };
  };
}

/** Whose joint each one is as generated, a right-hander's: the front side is their left. */
const PLAYED = Object.fromEntries(JOINTS.map((j) => [j, j === "nose" ? "head" : j.replace("left_", "front_").replace("right_", "back_")])) as Record<Joint, SemanticJoint>;
/** The bat as the generator marks it, from a pose's own: the top hand's grip, and which way it points. */
const playedBat = (p: Pose, H: number): { hd: V3; bd: V3 } => {
  const [h, toe] = [[...p.bat_handle!] as V3, [...p.bat_toe!] as V3];
  const bd = unit(sub(toe, h));
  return { hd: mul(sub(h, mul(bd, GRIP.top)), H), bd };
};

export function generate(opts: GenerateOptions): CaptureObservation {
  const H = opts.statureM;
  const s = opts.script;
  const R = rng(opts.seed);
  const RD = rng(opts.seed ^ 0x5eed); // separate stream so viewer depth never perturbs tracked data
  const noise = opts.noise ?? 0.0035;
  const fps = opts.fps;
  const n = opts.photoAtContact ? 1 : Math.round(opts.durationS * fps);

  // Contact time: when the ball reaches the contact plane, snapped to a frame.
  const releaseF = 18.5;
  const tb = s.ball.releaseT + (releaseF - s.ball.bounceF) / s.ball.speed;
  const postSpeed = s.ball.speed * 0.88;
  const rawContactT = tb + (s.ball.bounceF - s.ball.contactF) / postSpeed;
  const contactT = Math.round(rawContactT * fps) / fps;
  const contactP: V3 = [s.ball.contactF, s.ball.contactU, s.ball.lateral * 0.5];

  // Re-time the designated contact keyframe (nearest to ball arrival) to the snapped
  // contact time, and move the hands so the bat's sweet spot meets the ball there.
  const retime = <T,>(keys: Key<T>, value?: (v: T) => T): Key<T> => {
    let best = -1;
    for (let k = 0; k < keys.length; k++) {
      if (Math.abs(keys[k]![0] - rawContactT) < 0.1 && (best < 0 || Math.abs(keys[k]![0] - rawContactT) < Math.abs(keys[best]![0] - rawContactT))) best = k;
    }
    if (best < 0) return [...keys, [contactT, value ? value(keys[keys.length - 1]![1]) : keys[keys.length - 1]![1]] as [number, T]].sort((a, b) => a[0] - b[0]);
    return keys.map(([t, v], k) => (k === best ? [contactT, value ? value(v) : v] : [t, v]));
  };
  const sm = s.smooth === "pchip";
  const batDir = retime(s.batDir);
  const dirAtContact = unit(interpV(batDir, contactT, sm));
  const handsAtContact = sub(contactP, mul(dirAtContact, BAT_LEN * SWEET));
  const retimed = retime(s.hands, (v): V3 => (s.grip ? [handsAtContact[0], handsAtContact[1], v[2]] : handsAtContact));
  // Demonstrations: keys after contact keep their offset from the contact key (the hands give
  // a little and hold), wherever the bat actually met the ball.
  const ci = retimed.findIndex(([t]) => t === contactT);
  const was = ci >= 0 ? s.hands[ci]?.[1] : undefined;
  const hands: Key<V3> =
    sm && was && ci < s.hands.length
      ? retimed.map(([t, v], k) => (k > ci ? [t, add(v, sub(retimed[ci]![1], was))] : [t, v]))
      : retimed;

  const seg = { thigh: 0.245 * H, shank: 0.246 * H, trunk: 0.288 * H, upperArm: 0.186 * H, forearm: 0.146 * H, shoulderW: 0.23 * H, hipW: 0.17 * H };

  const times = opts.photoAtContact ? [contactT] : Array.from({ length: n }, (_, i) => i / fps);
  const body: ImgPoint[][] = [];
  const body3d: WorldPoint[][] = [];
  const vizDepth: number[][] = [];
  const handle: ImgPoint[] = [];
  const toe: ImgPoint[] = [];
  const ball: ImgPoint[] = [];

  const behind = opts.view === "behind";
  const frontOn = opts.view === "front_on" || behind; // any view along the pitch
  const proj = behind ? projectBehind : opts.view === "front_on" ? projectFront : project;
  const aspect = frontOn ? FRONT.aspect : ASPECT;
  const RW = rng(opts.seed ^ 0x3d3d); // separate stream for the monocular 3D estimate
  const poseWorld: CameraPoint[][] = [];
  const jitter = (p: [number, number], c: number): ImgPoint => {
    const sd = noise * (1.4 - c);
    return [p[0] + (gaussian(R) * sd) / aspect, p[1] + gaussian(R) * sd, c];
  };

  /** The feet, the trunk and the scripted hands at a time: everything no arm has a say in. */
  const stand = (t: number) => {
    const fa = interpV(s.frontAnkle, t, sm);
    const lift = s.backHeelLift ? interp(s.backHeelLift, t, sm) : 0;
    // Pivoting on the toes: the ankle rises most of the heel's lift and comes forward a little.
    const ba0 = interpV(s.backAnkle, t, sm);
    const ba: V3 = lift ? [ba0[0] + lift * 0.3, ba0[1] + lift * 0.75, ba0[2]] : ba0;
    const hip = interpV(s.hipC, t, sm);
    const lean = (interp(s.lean, t, sm) * Math.PI) / 180;
    const side = (interp(s.sideLean, t, sm) * Math.PI) / 180;
    const yaw = (interp(s.shoulderYaw, t, sm) * Math.PI) / 180;
    const hyaw = (interp(s.hipYaw, t, sm) * Math.PI) / 180;
    const trunkDir = unit([Math.sin(lean), Math.cos(lean) * Math.cos(side), Math.sin(side)]);
    const shC = add(hip, mul(trunkDir, seg.trunk));
    const shAxis: V3 = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const hipAxis: V3 = [Math.cos(hyaw), 0, -Math.sin(hyaw)];
    const fSh = add(shC, mul(shAxis, seg.shoulderW / 2));
    const bSh = sub(shC, mul(shAxis, seg.shoulderW / 2));
    return { fa, ba, lift, hip, hipAxis, trunkDir, shC, fSh, bSh, hd: interpV(hands, t, sm), bd: unit(interpV(batDir, t, sm)) };
  };

  // A demonstration's arms: where its script has the hands in the side-on picture, held as a person can.
  const held = s.grip === "held" ? heldThrough(s, stand, H, seg, opts.photoAtContact ? [contactT, contactT] : [0, n / fps], sm) : null;
  const blade = s.played ? playedBat(s.played(contactT), H) : held?.(contactT);
  // The ball meets the middle of the blade, wherever the hands turned out to be.
  const metAt: V3 = blade ? add(blade.hd, mul(blade.bd, BAT_LEN * SWEET)) : contactP;

  /** Every joint and the bat at a time, metres from the batter's stumps. */
  const moment = (t: number): { world: Record<Joint, V3>; hd: V3; bd: V3 } => {
    if (s.played) {
      const p = s.played(t);
      return { world: Object.fromEntries(JOINTS.map((j) => [j, mul([...p[PLAYED[j]]] as V3, H)])) as Record<Joint, V3>, ...playedBat(p, H) };
    }
    const { fa, ba, lift, hip, hipAxis, trunkDir, shC, fSh, bSh, ...scripted } = stand(t);
    let { hd, bd } = scripted;
    const fHip = add(hip, mul(hipAxis, seg.hipW / 2));
    const bHip = sub(hip, mul(hipAxis, seg.hipW / 2));
    const headC = add(add(shC, mul(trunkDir, 0.17 * H)), [interp(s.headFwd, t, sm), 0, 0]);
    const nose = add(headC, [0.09, -0.02, 0.02]);

    const kneeDrop = s.backKneeDrop ? interp(s.backKneeDrop, t, sm) : 0;
    const fKnee = ik(fHip, fa, seg.thigh, seg.shank, [1, 0, -0.1]);
    let bKnee = ik(bHip, ba, seg.thigh, seg.shank, [1, 0, 0.3]);
    if (kneeDrop) bKnee = [bKnee[0] + kneeDrop * 0.4, Math.max(0.05, bKnee[1] - kneeDrop), bKnee[2]];

    let fWrist: V3, bWrist: V3, fElbow: V3, bElbow: V3;
    if (held) ({ hd, bd, fWrist, fElbow, bWrist, bElbow } = held(t));
    else {
      const fPole: V3 = s.frontElbowPole ? interpV(s.frontElbowPole, t, sm) : [0.2, -1, 0.6];
      const bPole: V3 = s.backElbowPole ? interpV(s.backElbowPole, t, sm) : [-0.3, -1, 0.5];
      fWrist = hd;
      bWrist = add(hd, mul(bd, 0.09));
      fElbow = ik(fSh, fWrist, seg.upperArm, seg.forearm, fPole);
      bElbow = ik(bSh, bWrist, seg.upperArm, seg.forearm, bPole);
    }

    const heel = (a: V3): V3 => [a[0] - 0.05, Math.max(0.02, a[1] - 0.05), a[2]];
    const foot = (a: V3, dir: V3): V3 => [a[0] + dir[0] * 0.15, Math.max(0.02, a[1] - 0.06), a[2] + dir[2] * 0.15];

    const world: Record<Joint, V3> = {
      nose,
      left_shoulder: fSh,
      right_shoulder: bSh,
      left_elbow: fElbow,
      right_elbow: bElbow,
      left_wrist: fWrist,
      right_wrist: bWrist,
      left_hip: fHip,
      right_hip: bHip,
      left_knee: fKnee,
      right_knee: bKnee,
      left_ankle: fa,
      right_ankle: ba,
      left_heel: heel(fa),
      right_heel: lift ? [ba[0] - 0.05, ba[1] - 0.05 + lift * 0.25, ba[2]] : heel(ba),
      left_foot: foot(fa, [0.9, 0, 0.4]),
      right_foot: lift ? [ba[0] + 0.03, 0.02, ba[2] + 0.147] : foot(ba, [0.2, 0, 0.98]),
    };
    return { world, hd, bd };
  };

  for (const t of times) {
    const { world, hd, bd } = moment(t);
    opts.onFrame?.(t, world, { handle: hd, toe: add(hd, mul(bd, BAT_LEN)) }, ballAt(s.ball, t, contactT, metAt), contactT);
    const occluded = (j: Joint) =>
      !!opts.occlusion && t >= opts.occlusion.fromT && t <= opts.occlusion.toT && opts.occlusion.joints.includes(j);
    const frame: ImgPoint[] = [];
    const frame3d: WorldPoint[] = [];
    const frameCam: CameraPoint[] = [];
    const hipMid = mul(add(world.left_hip, world.right_hip), 0.5);
    for (const j of JOINTS) {
      const w = world[j];
      const farSide = j.startsWith("right_") && !j.includes("shoulder");
      const c = occluded(j) ? 0.25 : farSide ? 0.78 : 0.93;
      const p2 = jitter(proj(w), c);
      frame.push(j === "right_wrist" && opts.handNoise && p2 ? [p2[0] + (gaussian(R) * opts.handNoise) / aspect, p2[1] + gaussian(R) * opts.handNoise, p2[2]] : p2);
      frame3d.push([w[0], w[1], w[2], c]);
      // Monocular estimate in camera axes (x right, y down, z away), hip-centred:
      // depth is compressed and noisier than the image-plane axes, as with real models.
      // Side-on (a right-hander filmed from the off side): camera right is toward the bowler and
      // the off side is nearer the camera.
      const r = sub(w, hipMid);
      const sx = behind ? 1 : -1; // camera right is the off side from behind, the leg side from the bowler's end
      if (frontOn) frameCam.push([sx * r[2] + gaussian(RW) * 0.015, -r[1] + gaussian(RW) * 0.015, sx * r[0] * 0.88 + gaussian(RW) * 0.035, c]);
      else frameCam.push([r[0] + gaussian(RW) * 0.015, -r[1] + gaussian(RW) * 0.015, -r[2] * 0.88 + gaussian(RW) * 0.035, c]);
    }
    body.push(frame);
    body3d.push(frame3d);
    poseWorld.push(frameCam);
    // Simulated monocular depth estimate for the viewer: true lateral plus noise.
    vizDepth.push(JOINTS.map((j) => world[j][2] + gaussian(RD) * 0.04));

    const batOccluded = !!opts.occlusion?.dropBat && t >= opts.occlusion.fromT && t <= opts.occlusion.toT;
    if (opts.withBat === false || batOccluded) {
      handle.push(null);
      toe.push(null);
    } else {
      handle.push(jitter(proj(hd), 0.85));
      toe.push(jitter(proj(add(hd, mul(bd, BAT_LEN))), 0.8));
    }

    const bp = ballAt(s.ball, t, contactT, metAt);
    const ballOccluded = !!opts.occlusion?.dropBall && t >= opts.occlusion.fromT && t <= contactT + 0.05;
    const offStage = behind
      ? bp !== null && bp[0] < -0.4
      : frontOn
        ? bp !== null && FRONT.f - bp[0] < 6
        : bp !== null && (bp[0] > CAMERA.centreF + CAMERA.viewWidthM / 2 || bp[0] < -1.2);
    if (!bp || opts.withBall === false || !s.ball.visible || ballOccluded || offStage) {
      ball.push(null);
    } else {
      const ip = proj(bp);
      ball.push(ip[0] >= 0 && ip[0] <= 1 && ip[1] >= 0 && ip[1] <= 1 ? jitter(ip, 0.8) : null);
    }
  }

  // Mirror for a left-handed batter: flip the image and swap anatomical sides, so
  // the front (right) leg of a left-hander carries the same motion.
  let outBody = body;
  let outHandle = handle;
  let outToe = toe;
  let outBall = ball;
  let out3d = body3d;
  let outDepth = vizDepth;
  let outCam = poseWorld;
  let bowlerSide: "left" | "right" = "right";
  let stumpsX = FIXTURE_CALIBRATION.stumpsX;
  if (opts.handedness === "left") {
    const swap = (j: Joint): Joint => (j.startsWith("left_") ? (j.replace("left_", "right_") as Joint) : j.startsWith("right_") ? (j.replace("right_", "left_") as Joint) : j);
    const mirror = (p: ImgPoint): ImgPoint => (p ? [1 - p[0], p[1], p[2]] : null);
    outBody = body.map((fr) => JOINTS.map((j) => mirror(fr[JOINTS.indexOf(swap(j))] ?? null)));
    out3d = body3d.map((fr) => JOINTS.map((j) => fr[JOINTS.indexOf(swap(j))] ?? null));
    outDepth = vizDepth.map((fr) => JOINTS.map((j) => fr[JOINTS.indexOf(swap(j))] ?? 0));
    outCam = poseWorld.map((fr) =>
      JOINTS.map((j) => {
        const p = fr[JOINTS.indexOf(swap(j))] ?? null;
        return p ? ([-p[0], p[1], p[2], p[3]] as const) : null;
      }),
    );
    outHandle = handle.map(mirror);
    outToe = toe.map(mirror);
    outBall = ball.map(mirror);
    bowlerSide = "left";
    stumpsX = 1 - stumpsX;
  }

  const bounceFrame = Math.round(tb * fps);
  const contactFrame = Math.round(contactT * fps);
  const qualityFrames = Array.from({ length: Math.min(n, 24) }, (_, k) => {
    const i = Math.floor((k * n) / Math.min(n, 24));
    return { frame: i, brightness: 0.52 + 0.02 * gaussian(R), contrast: 0.21, sharpness: fps >= 100 ? 0.034 : 0.02, backgroundMotion: 0.008 };
  });

  return {
    schema: "align.observation/1",
    id: opts.id,
    source: "fixture",
    demo: true,
    label: opts.label,
    media: {
      kind: opts.photoAtContact ? "photo" : "video",
      width: frontOn ? 1080 : 1920,
      height: frontOn ? 1920 : 1080,
      fps: opts.photoAtContact ? null : fps,
      fpsSource: opts.photoAtContact ? "unknown" : "fixture",
      durationMs: opts.photoAtContact ? 0 : Math.round(opts.durationS * 1000),
      frameCount: n,
    },
    tier: opts.tier ?? "quick",
    athlete: { handedness: opts.handedness, heightCm: Math.round(H * 100) },
    // A phone on a tripod: the camera doesn't move.
    camera: { view: behind ? "behind" : frontOn ? "front_on" : "side_on", bowlerSide, shift: outBody.map(() => [0, 0] as const) },
    calibration: frontOn
      ? { source: "none", metresPerUnit: null, stumpsX: null, groundY: null }
      : { source: "fixture", metresPerUnit: FIXTURE_CALIBRATION.metresPerUnit, stumpsX, groundY: FIXTURE_CALIBRATION.groundY },
    quality: { frames: qualityFrames, maxPeople: opts.maxPeople ?? 1 },
    t: times.map((t) => Math.round(t * 1000 * 100) / 100),
    body: outBody,
    body3d: opts.include3d ? out3d : undefined,
    vizDepth: outDepth,
    // Every view carries the pose estimate, as the capture records it.
    poseWorld: outCam,
    bat: { source: opts.withBat === false ? "none" : (opts.batSource ?? "fixture"), handle: outHandle, toe: outToe },
    ball: { source: opts.withBall === false || !s.ball.visible ? "none" : "fixture", points: outBall },
    marks: {
      bounceFrame: opts.marks?.bounce && !opts.photoAtContact ? bounceFrame : null,
      contactFrame: opts.marks?.contact && !opts.photoAtContact ? contactFrame : null,
    },
  };
}

/** Visualisation-only lateral positions for the 3D viewer (never used by metrics). */
export function fixtureWorld(obs: CaptureObservation) {
  return obs.body3d ?? null;
}
