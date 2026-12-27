// The batter as a whole person through a clip: every joint placed in body heights on the shot's own
// axes (forward, up, across to the off side), so the batter in kit (lib/batter-rig.ts) can be drawn
// wherever a report has no picture to show, and turned round. The camera `asFilmed` stands that
// figure exactly where the picture had the batter (tests/batter-track.test.ts holds it to that).
//
// Display only: the analysis never reads this. Points are smoothed to be looked at, each frame
// leaning on the ones where the tracker was surer; a joint it didn't see is placed from the frames
// round it and named in `hidden`, so the page can say so. How near or far a joint is comes from two
// cameras where there were two, else it is the pose model's estimate from one.

import { frameSize } from "@/engine/alignment";
import { JOINT_LABEL, type Pose, type V3 } from "@/engine/pose-model";
import { STRAIGHT, between, holdThrough, inHold, type Hold, type Seen, type Trust } from "@/engine/hold";
import { GRIP, add, carry, distance, dot, lerp, mid, mul, sub, twoBone, unit } from "@/engine/rig";
import { buildScene, semanticToJoint, type Scene, type SemanticJoint } from "@/engine/scene";
import { J, type CaptureObservation } from "@/engine/types";
import { ARMS, built } from "./batter-build";
import { stood } from "./batter-stand";
import { cameraFor, toScreen, type Camera } from "./motion/view";
import { SEEN_MIN } from "./viz";

const PARTS = Object.keys(JOINT_LABEL) as SemanticJoint[];

export interface BatterTrack {
  scene: Scene;
  /** Degrees round the batter the camera stood: 0 on their off side, 180 on their leg side, 90 at the bowler's end, -90 behind. */
  yaw: number;
  /** -1 for a left-hander, whose off side is the other way: they are drawn as they stood, never mirrored. */
  flip: 1 | -1;
  /** Null in a frame with no batter in it. */
  poses: Array<Pose | null>;
  /** The joints the tracker didn't see in each frame, placed from the frames round it. */
  hidden: SemanticJoint[][];
  ball: Array<V3 | null>;
  /** How the picture lies on those axes: the batter's standing height as a share of the picture's, the ground's place in it, and its shape. */
  picture: { tall: number; ground: number; aspect: number };
  /** Where each frame's own picture has the front ankle (shares of it), and how tall the batter stands in it: `picture.tall` all through, unless the camera moved or zoomed. */
  inPicture: Array<{ ankle: readonly [number, number]; tall: number } | null>;
  /** The stumps' place along the pitch and a metre's length, in body heights, when the clip was marked with them. */
  pitch: { stumps: number; metre: number } | null;
  /** Whether depth was seen by two cameras or is an estimate from one. */
  depth: "seen" | "estimated" | "none";
}

/** A part of the picture, in shares of it. */
export interface View {
  x: number;
  y: number;
  w: number;
  h: number;
}

// How long each thing is smoothed over, in seconds: the body lightly, one camera's depth more.
const SMOOTH = { body: 0.035, depth: 0.1, bat: 0.02, ball: 0.012 } as const;
/** A batter lost for no longer than this (seconds) is still drawn: a blink of the tracker isn't them leaving. */
const BLINK = 0.1;

/** The two ways across a camera turned `yaw` round the batter: to its right, and toward it. */
const across = (yaw: number) => {
  const c = cameraFor({ W: 1, H: 1, scale: 1, groundY: 0, yaw, pitch: 0, centre: [0, 0] });
  return { right: c.right, toward: c.toward };
};

/** Worked out once for each clip, however many pictures of it a page shows. `known`: the movement itself, where the clip was made from one ("Try this"). */
const made = new WeakMap<CaptureObservation, BatterTrack>();
export function batterTrack(obs: CaptureObservation, known: ((t: number) => Pose) | null = null): BatterTrack {
  let track = made.get(obs);
  if (!track) made.set(obs, (track = trackOf(obs, known)));
  return track;
}

function trackOf(obs: CaptureObservation, known: ((t: number) => Pose) | null): BatterTrack {
  const scene = buildScene(obs);
  const aspect = obs.media.width / obs.media.height;
  const ground = scene.toImage({ f: 0, u: 0 })[1];
  const tall = ground - scene.toImage({ f: 0, u: scene.stature })[1];
  const left = obs.athlete.handedness === "left";
  const flip: 1 | -1 = left ? -1 : 1;
  const yaw = scene.plane === "frontal" ? (obs.camera.view === "behind" ? -90 : 90) : (obs.camera.bowlerSide === "left") === left ? 0 : 180;
  const { right, toward } = across(yaw);
  const fps = obs.media.kind === "photo" ? 0 : obs.media.fps && obs.media.fps > 0 ? obs.media.fps : 30;
  const n = obs.body.length;
  const usable = Number.isFinite(tall) && tall > 0;

  // The picture's own axes, in body heights: right of its middle, above the ground, toward the camera.
  const sizes = Array.from({ length: n }, (_, i) => {
    const own = scene.cameraMoving ? frameSize(scene, i) / scene.stature : 1;
    return tall * (Number.isFinite(own) && own > 0 ? own : 1);
  });
  const place = (i: number, p: readonly [number, number, number?], deep: number): V3 => [((p[0] - 0.5) * aspect) / sizes[i]!, (ground - p[1]) / sizes[i]!, deep];
  const deep = depthOf(obs, scene, toward);

  const seen: Record<string, number[]> = {};
  const at: Record<string, Array<V3 | null>> = {};
  for (const part of PARTS) {
    const j = J[semanticToJoint(part, scene.front)];
    seen[part] = obs.body.map((b) => b[j]?.[2] ?? 0);
    at[part] = obs.body.map((b, i) => (usable && b[j] ? place(i, b[j]!, deep.of(i, j)) : null));
  }
  fillIn(at);
  const steady = [SMOOTH.body * fps, SMOOTH.body * fps, (deep.kind === "seen" ? SMOOTH.body : SMOOTH.depth) * fps] as const;
  for (const part of PARTS) at[part] = still(smooth(at[part]!, seen[part]!.map((c) => Math.max(0.05, c * c)), steady, Math.round(BLINK * fps)), fps);

  const world = (p: V3): V3 => add(add(mul(right, p[0] * flip), [0, p[1], 0]), mul(toward, p[2]));
  const batted = obs.bat.source !== "none";
  const hands = Array.from({ length: n }, (_, i) => {
    const [a, b] = [at.front_wrist![i], at.back_wrist![i]];
    return a && b ? (a[2] + b[2]) / 2 : 0;
  });
  const end = (xs: CaptureObservation["bat"]["handle"]) => smooth(xs.map((p, i) => (usable && batted && p ? place(i, p, hands[i]!) : null)), null, SMOOTH.bat * fps);
  const [handle, toe] = [end(obs.bat.handle), end(obs.bat.toe)];

  // Where the points say each joint is; where that person stood (batter-stand.ts); and the drawn batter standing there.
  const sight = deep.kind === "seen" ? null : toward;
  const times = Array.from({ length: n }, (_, i) => i / (fps || 1));
  const points = Array.from({ length: n }, (_, i): Pose | null => {
    if (PARTS.some((part) => !at[part]![i])) return null;
    const [h, t] = [handle[i], toe[i]];
    return Object.fromEntries([...PARTS.map((part) => [part, world(at[part]![i]!)]), ...(h && t ? [["bat_handle", world(h)], ["bat_toe", world(t)]] : [])]) as Pose;
  });
  const stand = known ? { poses: times.map(known), sizes: times.map(() => 1), moved: (_: number, p: V3) => p } : stood(points, times, sight, scene.cameraMoving);
  const bats: Array<{ handle: V3; toe: V3 } | null> = Array.from({ length: n }, () => null);
  const held: Array<((p: V3) => V3) | null> = Array.from({ length: n }, () => null);
  const poses = stand.poses.map((p, i): Pose | null => {
    if (!p) return null;
    const { bat_handle: h, bat_toe: t, ...body } = p;
    const drawn = built(known ? p : (body as Pose), { sight: known ? null : sight });
    held[i] = drawn.held;
    if (known) return drawn.pose;
    if (h && t) bats[i] = { handle: drawn.held(h), toe: add(drawn.held(h), sub(t, h)) };
    return drawn.pose;
  });
  if (!known) holdBats(poses, fps, { bat: bats, sure: (part, i) => Math.max(0.1, seen[part]![i]!), sight, deep: deep.kind === "none" ? 12 : 5 });
  const hidden = Array.from({ length: n }, (_, i) => PARTS.filter((part) => seen[part]![i]! < SEEN_MIN));

  // The ball, and the bat it meets, together: it goes wherever the drawn hands have the bat from where the points had it.
  const flown = smoothBall(obs.ball.points.map((p, i) => (usable && p ? stand.moved(i, world(place(i, p, 0))) : null)), fps || 30);
  const met = meets(flown, stand.poses);
  const aside = met !== null && held[met] ? sub(held[met]!(flown[met]!), flown[met]!) : ([0, 0, 0] as V3);
  const ball = flown.map((p) => p && add(p, aside));

  // The stumps and creases, only where they were marked on a side-on picture.
  const metre = scene.unit === "m" ? 1 / scene.stature : null;
  const stumps = scene.toImage({ f: 0, u: 0 })[0];
  const size = stand.sizes[0] ?? 1;
  return {
    scene, yaw, flip, poses, hidden, ball,
    picture: { tall: scene.cameraMoving ? tall : tall / size, ground, aspect },
    inPicture: points.map((p, i) => {
      const a = at.front_ankle![i];
      return p && a ? { ankle: [0.5 + (a[0] * sizes[i]!) / aspect, ground - a[1] * sizes[i]!], tall: sizes[i]! / stand.sizes[i]! } : null;
    }),
    pitch: metre && scene.plane !== "frontal" && usable ? { stumps: world(place(0, [stumps, ground], 0))[0] * size, metre: metre * size } : null,
    depth: deep.kind,
  };
}

/** The frame the ball is nearest the bat in; null when it never comes near one. */
function meets(ball: Array<V3 | null>, poses: Array<Pose | null>): number | null {
  let [best, at] = [0.15, null as number | null];
  ball.forEach((p, i) => {
    const q = poses[i];
    if (!p || !q?.bat_handle || !q.bat_toe) return;
    // In the picture: neither one's depth was seen.
    const [a, b, c] = [q.bat_handle, q.bat_toe, p];
    const along = sub(b, a);
    const u = Math.max(0, Math.min(1, dot(sub(c, a), along) / (dot(along, along) || 1)));
    const off = distance(c, add(a, mul(along, u)));
    if (off < best) [best, at] = [off, i];
  });
  return at;
}

/** How far each joint is toward the camera from the middle of the hips, in body heights. */
function depthOf(obs: CaptureObservation, scene: Scene, toward: V3): { kind: BatterTrack["depth"]; of: (frame: number, joint: number) => number } {
  const hips = [J.left_hip, J.right_hip] as const;
  const fromHips = (read: (i: number, j: number) => number | null, kind: BatterTrack["depth"]) => ({
    kind,
    of: (i: number, j: number) => {
      const [p, a, b] = [read(i, j), read(i, hips[0]), read(i, hips[1])];
      return p === null || a === null || b === null ? 0 : p - (a + b) / 2;
    },
  });
  const height = (obs.athlete.heightCm ?? 175) / 100;
  if (obs.body3d) {
    const k = scene.unit === "m" ? 1 / scene.stature : 1 / height;
    return fromHips((i, j) => {
      const p = obs.body3d![i]?.[j];
      return p ? (p[0] * toward[0] + p[2] * toward[2]) * k : null;
    }, "seen");
  }
  if (obs.poseWorld) {
    // The pose model's own metres, by the size it gives this batter.
    const k = 1 / (poseSize(obs) || height);
    return fromHips((i, j) => {
      const p = obs.poseWorld![i]?.[j];
      return p ? -p[2] * k : null;
    }, "estimated");
  }
  if (obs.vizDepth && scene.plane !== "frontal") return fromHips((i, j) => obs.vizDepth![i]?.[j] ?? null, "estimated");
  return { kind: "none", of: () => 0 };
}

/** The batter's standing height in the pose model's own metres: legs and trunk are 0.779 of it, as the engine has it. */
function poseSize(obs: CaptureObservation): number {
  const sums: number[] = [];
  for (const row of obs.poseWorld!) {
    const long = (...js: Array<keyof typeof J>) => {
      let sum = 0;
      for (let i = 1; i < js.length; i++) {
        const [a, b] = [row[J[js[i - 1]!]], row[J[js[i]!]]];
        if (!a || !b) return NaN;
        sum += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      }
      return sum;
    };
    const legs = Math.max(long("left_shoulder", "left_hip", "left_knee", "left_ankle"), long("right_shoulder", "right_hip", "right_knee", "right_ankle"));
    if (Number.isFinite(legs)) sums.push(legs / 0.779);
  }
  sums.sort((a, b) => a - b);
  return sums[Math.floor(sums.length / 2)] ?? 0;
}

/** Where a joint hangs from, and where it is taken to be when it was never seen beside its parent. */
const HANGS: Array<[SemanticJoint, SemanticJoint, V3]> = [
  ...(["front", "back"] as const).flatMap(
    (s): Array<[SemanticJoint, SemanticJoint, V3]> => [
      [`${s}_hip`, s === "front" ? "back_hip" : "front_hip", [0, 0, 0]],
      [`${s}_shoulder`, `${s}_hip`, [0, 0.288, 0]],
      [`${s}_wrist`, s === "front" ? "back_wrist" : "front_wrist", [0, 0, 0]],
      [`${s}_elbow`, `${s}_shoulder`, [0, -0.17, 0]],
      [`${s}_wrist`, `${s}_elbow`, [0, -0.14, 0]],
      [`${s}_knee`, `${s}_hip`, [0, -0.245, 0]],
      [`${s}_ankle`, `${s}_knee`, [0, -0.246, 0]],
      [`${s}_heel`, `${s}_ankle`, [0, -0.03, -0.02]],
      [`${s}_foot`, `${s}_ankle`, [0, -0.035, 0.09]],
    ],
  ),
  ["head", "front_shoulder", [0, 0.13, 0]],
];
/** An elbow or a knee is between two others: with both of those there, it is where the two bones meet. */
const BETWEEN: Partial<Record<SemanticJoint, SemanticJoint>> = { front_elbow: "front_wrist", back_elbow: "back_wrist", front_knee: "front_ankle", back_knee: "back_ankle" };

/** Puts in the joints a frame is missing, each as it was beside the one it hangs from before and after. */
function fillIn(at: Record<string, Array<V3 | null>>) {
  for (const [part, from, standing] of HANGS) {
    const [xs, ps] = [at[part]!, at[from]!];
    if (xs.every(Boolean)) continue;
    const known = xs.flatMap((p, i) => (p && ps[i] ? [i] : []));
    // Two hands are only known to be together where they were seen together.
    if (!known.length && part.endsWith("wrist") && from.endsWith("wrist")) continue;
    const next = BETWEEN[part] ? at[BETWEEN[part]!]! : null;
    const long = (a: Array<V3 | null>, b: Array<V3 | null>) => {
      const ls = a.flatMap((p, i) => (p && b[i] ? [distance(p, b[i]!)] : [])).sort((x, y) => x - y);
      return ls[Math.floor(ls.length / 2)] ?? 0;
    };
    const [first, second] = next ? [long(ps, xs), long(xs, next)] : [0, 0];
    const beside = (k: number) => sub(xs[k]!, ps[k]!);
    at[part] = xs.map((p, i) => {
      if (p || !ps[i]) return p;
      const before = known.findLast((k) => k < i);
      const after = known.find((k) => k > i);
      const hangs =
        before !== undefined && after !== undefined
          ? add(beside(before), mul(sub(beside(after), beside(before)), (i - before) / (after - before)))
          : known.length ? beside((before ?? after)!) : standing;
      return next?.[i] && first && second ? twoBone(ps[i]!, first, second, next[i]!, hangs).mid : add(ps[i]!, hangs);
    });
  }
}

/** Moments a second the hold is worked out at: hands turn little on a handle between two of them, and a phone has a report to open. */
const HOLDS_PER_S = 20;
/**
 * Both hands on a bat that was followed, held as a person can through each stretch it was (src/engine/hold.ts): where the
 * picture shows the arms and the bat, they stay; how near each hand is, which one camera only guesses, is
 * where arms of one length and hands on one handle put it.
 */
function holdBats(
  poses: Array<Pose | null>, fps: number,
  o: { bat: Array<{ handle: V3; toe: V3 } | null>; sure: (part: SemanticJoint, i: number) => number; sight: V3 | null; deep: number },
): void {
  const with_ = poses.flatMap((p, i) => (p && o.bat[i] ? [i] : []));
  if (!with_.length) return;
  // The mark is at the top hand's grip. A bat is as long as it is ever seen; shorter, it points toward the lens or away.
  const lengths = with_.map((i) => distance(o.bat[i]!.handle, o.bat[i]!.toe)).sort((a, b) => a - b);
  const long = Math.min(0.6, Math.max(0.36, lengths[Math.floor(lengths.length * 0.95)]!));
  const body = [...poses];
  const seen = (i: number): Seen => {
    const p = body[i]!;
    const { handle, toe } = o.bat[i]!;
    const [way, share] = [unit(sub(toe, handle)) ?? ([0, -1, 0] as V3), distance(handle, toe) / long];
    const both = (part: "elbow" | "wrist") => ({ front: o.sure(`front_${part}`, i), back: o.sure(`back_${part}`, i) });
    return {
      shoulders: { front: p.front_shoulder, back: p.back_shoulder }, hips: mid(p.front_hip, p.back_hip), bones: ARMS,
      elbows: { front: p.front_elbow, back: p.back_elbow }, wrists: { front: p.front_wrist, back: p.back_wrist },
      sure: { elbows: both("elbow"), wrists: both("wrist") },
      bat: { handle: add(handle, mul(way, GRIP.top)), dir: mul(way, o.sight && share < 0.9 ? Math.max(0.05, share) : 1) },
    };
  };
  const trust: Trust = { sight: o.sight && unit(o.sight), deep: o.deep, handle: 1.2, lean: 2.5, face: 15, straight: STRAIGHT, arms: 4 };
  const every = Math.max(1, Math.round((fps || 1) / HOLDS_PER_S));
  for (let a = 0; a < with_.length; ) {
    let b = a;
    while (b + 1 < with_.length && with_[b + 1] === with_[b]! + 1) b++;
    const span = with_.slice(a, b + 1);
    const at = span.filter((_, k) => k % every === 0 || k === span.length - 1);
    const from = at.map(seen);
    const holds = holdThrough(from, at.map((i) => i / (fps || 1)), trust);
    for (const i of span) {
      const k = Math.min(at.length - 1, Math.max(0, at.findLastIndex((x) => x <= i)));
      const next = Math.min(at.length - 1, k + 1);
      const u = next > k ? (i - at[k]!) / (at[next]! - at[k]!) : 0;
      if (u <= 0) {
        poses[i] = inHold(poses[i]!, holds[k]!, ARMS);
        continue;
      }
      // Between two of them the bat goes where it was seen, moved by as much as they moved it.
      const { bat } = seen(i);
      const moved = (f: (h: Hold) => V3, g: (s: Seen) => V3) => lerp(sub(f(holds[k]!), g(from[k]!)), sub(f(holds[next]!), g(from[next]!)), u);
      const hold = between(holds[k]!, holds[next]!, u);
      const dir = unit(add(bat.dir, moved((h) => h.dir, (x) => x.bat.dir))) ?? hold.dir;
      poses[i] = inHold(poses[i]!, { ...hold, handle: add(bat.handle, moved((h) => h.handle, (x) => x.bat.handle)), dir, face: carry(hold.face, hold.dir, dir) }, ARMS);
    }
    a = b + 1;
  }
}
// ---------- Cameras ----------

/** The camera that stands the figure exactly where this part of the picture, drawn at this size, has the batter. */
export function asFilmed(t: Pick<BatterTrack, "yaw" | "flip" | "picture">, view: View, size: { w: number; h: number }): Camera {
  const scale = (t.picture.tall * size.w) / (t.picture.aspect * view.w);
  const middle = ((0.5 - view.x) / view.w) * size.w;
  const c = cameraFor({ W: size.w, H: size.h, scale, groundY: ((t.picture.ground - view.y) / view.h) * size.h, yaw: t.yaw, pitch: 0, centre: [0, 0], flip: t.flip });
  const k = (t.flip * (size.w / 2 - middle)) / scale;
  return { ...c, centre: [c.right[0] * k, c.right[2] * k] };
}

/** A camera turned to `yaw`, `pitch` degrees above, the batter in the middle at `scale` px a body height. */
export function turnedTo(t: Pick<BatterTrack, "flip">, about: readonly [number, number], size: { w: number; h: number }, scale: number, yaw: number, pitch: number): Camera {
  const lift = Math.cos((pitch * Math.PI) / 180);
  return cameraFor({ W: size.w, H: size.h, scale, groundY: size.h / 2 + 0.5 * scale * lift, yaw, pitch, centre: about, flip: t.flip });
}

/** A batter at one frame of their own clip. */
export interface Standing {
  track: BatterTrack;
  frame: number;
}
/** Room round two batters framed together, in body heights: a head is above its nose, and a ring goes round it. */
const ROOM = { top: 0.18, bottom: 0.07, side: 0.1 } as const;

/**
 * Two batters framed alike, for two pictures side by side: both seen from where the first was filmed,
 * the same size, front foot in the same place, and all of both inside. So what looks different in
 * the two pictures is the batter, not the picture. `view` is the part of the first one's own picture
 * that does it. Null when either has no batter in that frame.
 */
export function framedAlike(you: Standing, them: Standing | null, size: { w: number; h: number }): { view: View; you: Camera; them: Camera | null } | null {
  const { track, frame } = you;
  const [mine, theirs] = [track.poses[frame], them?.track.poses[them.frame]];
  if (!mine || (them && !theirs)) return null;
  const from = (flip: number) => cameraFor({ W: 0, H: 0, scale: 1, groundY: 0, yaw: track.yaw, pitch: 0, centre: [0, 0], flip });
  const reach = [reachOf(mine, from(track.flip)), ...(them && theirs ? [reachOf(theirs, from(them.track.flip))] : [])];
  const [left, right] = [Math.min(...reach.map((r) => r.left)) - ROOM.side, Math.max(...reach.map((r) => r.right)) + ROOM.side];
  const [top, bottom] = [Math.min(...reach.map((r) => r.top)) - ROOM.top, Math.max(0, ...reach.map((r) => r.bottom)) + ROOM.bottom];
  const scale = Math.min(size.w / (right - left), size.h / (bottom - top));
  const foot = size.w / 2 - ((left + right) / 2) * scale;
  const ground = size.h - bottom * scale;
  const camera = (pose: Pose, flip: number): Camera => {
    const c = cameraFor({ W: size.w, H: size.h, scale, groundY: ground, yaw: track.yaw, pitch: 0, centre: [0, 0], flip });
    const k = (flip * (size.w / 2 - foot)) / scale;
    return { ...c, centre: [pose.front_ankle[0] + c.right[0] * k, pose.front_ankle[2] + c.right[2] * k] };
  };
  // The same place in the first one's own picture.
  const { aspect } = track.picture;
  const { ankle, tall } = track.inPicture[frame]!;
  const w = (tall * size.w) / (aspect * scale);
  const h = (w * aspect * size.h) / size.w;
  return {
    view: { x: ankle[0] - (foot / size.w) * w, y: ankle[1] + mine.front_ankle[1] * tall - (ground / size.h) * h, w, h },
    you: camera(mine, track.flip),
    them: them && theirs ? camera(theirs, them.track.flip) : null,
  };
}

/** The batter at a frame, or part of the way from one to the next while the movement plays. */
export function poseAt(t: Pick<BatterTrack, "poses">, frame: number): Pose | null {
  const i = Math.max(0, Math.min(t.poses.length - 1, Math.floor(frame)));
  const [a, b, u] = [t.poses[i], t.poses[i + 1], frame - i];
  if (!a || !b || u <= 0) return (u > 0.5 ? (b ?? a) : (a ?? null)) ?? null;
  const next = { ...(u < 0.5 ? a : b) };
  for (const k of Object.keys(next) as Array<keyof Pose>) {
    const [p, q] = [a[k], b[k]];
    if (p && q) next[k] = add(p, mul(sub(q, p), u));
  }
  return next;
}

/** Where a batter stands through a clip: the middle of the hips, forward and across. */
export function standsAt(t: BatterTrack): readonly [number, number] {
  const ps = t.poses.filter((p): p is Pose => !!p);
  if (!ps.length) return [0, 0];
  const mean = (k: 0 | 2) => ps.reduce((s, p) => s + (p.front_hip[k] + p.back_hip[k]) / 2, 0) / ps.length;
  return [mean(0), mean(2)];
}

/** How much of a drawing a figure fills: its reach left, right, up and down of the ground under its front foot, in body heights. */
export function reachOf(p: Pose, c: Pick<Camera, "right" | "up" | "flip">): { left: number; right: number; top: number; bottom: number } {
  const unitCamera: Camera = { W: 0, H: 0, scale: 1, groundY: 0, toward: [0, 0, 0], centre: [p.front_ankle[0], p.front_ankle[2]], right: c.right, up: c.up, flip: c.flip };
  const pts = Object.entries(p).flatMap(([k, q]) => (k === "bat_face" || !q ? [] : [toScreen(unitCamera, q as V3)]));
  const xs = pts.map((q) => q[0]);
  const ys = pts.map((q) => q[1]);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

// ---------- Smoothing, for looking at only ----------

/**
 * Each point averaged with the ones round it (a bell curve, so nothing lags), leaning on the frames
 * where the tracker was surer. `sigma` in frames, one for all three axes or one each. A frame with no
 * point stays empty, unless there are points on both sides of it no more than `blink` frames apart.
 */
function smooth(xs: Array<V3 | null>, weight: number[] | null, sigma: number | readonly [number, number, number], blink = 0): Array<V3 | null> {
  const sigmas = typeof sigma === "number" ? ([sigma, sigma, sigma] as const) : sigma;
  const reach = Math.max(blink, Math.ceil(Math.max(...sigmas) * 2.5));
  const bell = (k: number, s: number) => (s < 0.5 ? (k === 0 ? 1 : 0) : Math.exp(-(k * k) / (2 * s * s)));
  const seen = sigmas.map((s) => Array.from({ length: reach + 1 }, (_, k) => bell(k, s)));
  // A frame that blinked leans on its neighbours, however light the smoothing.
  const blinked = sigmas.map((s) => Array.from({ length: reach + 1 }, (_, k) => bell(k, Math.max(1, blink / 2, s))));
  const near = (i: number, way: 1 | -1) => {
    for (let k = 1; k <= blink; k++) if (xs[i + way * k]) return k;
    return Infinity;
  };
  return xs.map((p, i) => {
    if (!p && near(i, -1) + near(i, 1) > blink + 1) return null;
    const one = (axis: 0 | 1 | 2) => {
      let sum = 0;
      let by = 0;
      for (let k = -reach; k <= reach; k++) {
        const q = xs[i + k];
        if (!q) continue;
        const w = (weight?.[i + k] ?? 1) * (p ? seen : blinked)[axis]![Math.abs(k)]!;
        sum += q[axis] * w;
        by += w;
      }
      return sum / by;
    };
    return [one(0), one(1), one(2)];
  });
}

/** How long a point that hardly moves is evened over (seconds), and what hardly moving is (body heights: a tracker's own tremble). */
const STILL = { s: 0.12, by: 0.007 } as const;
/**
 * Someone standing still, trembling because the tracker does: each point leans on the ones near it in time only as far as
 * they are near it in the picture too, so a stance is still and a swing keeps its speed.
 */
function still(xs: Array<V3 | null>, fps: number): Array<V3 | null> {
  const sigma = STILL.s * fps;
  const reach = Math.ceil(sigma * 2.5);
  if (reach < 1) return xs;
  return xs.map((p, i) => {
    if (!p) return null;
    const sum: [number, number, number] = [0, 0, 0];
    let by = 0;
    for (const way of [1, -1]) for (let k = way > 0 ? 0 : 1; k <= reach; k++) {
      const q = xs[i + way * k];
      if (!q) break;
      const off = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2;
      const w = Math.exp(-0.5 * ((k / sigma) ** 2 + off / STILL.by ** 2));
      // Gone from here: what comes back later is another stay.
      if (off > (5 * STILL.by) ** 2) break;
      by += w;
      for (const a of [0, 1, 2] as const) sum[a] += q[a] * w;
    }
    return [sum[0] / by, sum[1] / by, sum[2] / by];
  });
}

/** Least-squares quadratic in time per axis; null when the fit is poor (not free flight). */
function flight(idx: number[], pts: V3[]): V3[] | null {
  const n = idx.length;
  if (n < 4) return null;
  const ts = idx.map((i) => i - idx[0]!);
  const s = [1, 2, 3, 4].map((e) => ts.reduce((a, t) => a + t ** e, 0)) as [number, number, number, number];
  const A = [[n, s[0], s[1]], [s[0], s[1], s[2]], [s[1], s[2], s[3]]];
  const det = (m: number[][]) =>
    m[0]![0]! * (m[1]![1]! * m[2]![2]! - m[1]![2]! * m[2]![1]!) - m[0]![1]! * (m[1]![0]! * m[2]![2]! - m[1]![2]! * m[2]![0]!) + m[0]![2]! * (m[1]![0]! * m[2]![1]! - m[1]![1]! * m[2]![0]!);
  const D = det(A);
  if (Math.abs(D) < 1e-9) return null;
  const coef = [0, 1, 2].map((axis) => {
    const b = [0, 1, 2].map((e) => ts.reduce((a, t, k) => a + pts[k]![axis]! * t ** e, 0));
    return [0, 1, 2].map((c) => det(A.map((row, r) => row.map((x, j) => (j === c ? b[r]! : x)))) / D);
  });
  const out = ts.map((t): V3 => {
    const [x, y, z] = coef.map(([a, b, c]) => a! + b! * t + c! * t * t);
    return [x!, y!, z!];
  });
  const off = Math.sqrt(out.reduce((a, p, k) => a + distance(p, pts[k]!) ** 2, 0) / n);
  return off < 0.035 ? out : null;
}

/** The ball: split at bounces, at the bat and at gaps, each piece a free flight. Corners stay sharp; noise goes; gaps stay gaps. */
function smoothBall(ball: Array<V3 | null>, fps: number): Array<V3 | null> {
  const light = smooth(ball, null, 1.2);
  const k = Math.max(1, Math.round(0.02 * fps));
  const turn = ball.map((_, i) => {
    const [a, b, c] = [light[i - k], light[i], light[i + k]];
    if (!a || !b || !c) return 0;
    const [u, v] = [unit(sub(b, a)), unit(sub(c, b))];
    return u && v ? Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]))) : 0;
  });
  const corner = (i: number) => turn[i]! >= 0.6 && Array.from({ length: 2 * k + 1 }, (_, o) => i - k + o).every((j) => (turn[j] ?? 0) <= turn[i]!);
  const out: Array<V3 | null> = ball.map(() => null);
  let piece: number[] = [];
  const flush = () => {
    if (!piece.length) return;
    const pts = piece.map((i) => ball[i]!);
    const line = flight(piece, pts) ?? smooth(pts, null, Math.max(0.8, SMOOTH.ball * fps));
    piece.forEach((i, j) => (out[i] ??= line[j]!));
  };
  ball.forEach((p, i) => {
    if (!p) {
      if (piece.length && i - piece[piece.length - 1]! > 2) {
        flush();
        piece = [];
      }
      return;
    }
    piece.push(i);
    if (corner(i)) {
      flush();
      piece = [i]; // the corner belongs to both pieces
    }
  });
  flush();
  return out;
}
