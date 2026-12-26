// Where a batter is seen from, for every screen that draws one: a camera turned any way round them, and where it
// puts a point. The 3D drawing (components/model/batter-scene.ts) and whatever is drawn over it use the same one.

import type { Pose } from "@/engine/pose-model";
import type { V3 } from "@/engine/rig";

export interface Camera {
  /** viewBox width and height, the scale (viewBox units per body height) and the ground's y. */
  W: number;
  H: number;
  scale: number;
  groundY: number;
  right: V3;
  up: V3;
  toward: V3;
  /** The point (forward, across) kept in the middle of the picture. */
  centre: readonly [number, number];
  /** -1 for a left-hander: the picture is seen from their own off side (nothing is mirrored in the pose). */
  flip: number;
}

/**
 * A camera turned `yaw` degrees round the batter from side-on (0: from the off side; 90: from the
 * bowler's end) and `pitch` degrees above. `flip` -1 for a left-hander, seen from their own off side.
 */
export function cameraFor(o: { W: number; H: number; scale: number; groundY: number; yaw: number; pitch: number; centre: readonly [number, number]; flip?: number }): Camera {
  const t = (o.yaw * Math.PI) / 180;
  const p = (o.pitch * Math.PI) / 180;
  return {
    W: o.W, H: o.H, scale: o.scale, groundY: o.groundY, flip: o.flip ?? 1, centre: o.centre,
    right: [Math.cos(t), 0, -Math.sin(t)],
    up: [-Math.sin(p) * Math.sin(t), Math.cos(p), -Math.sin(p) * Math.cos(t)],
    toward: [Math.cos(p) * Math.sin(t), Math.sin(p), Math.cos(p) * Math.cos(t)],
  };
}
/** A point of the pose on the picture (viewBox units), as the 3D drawing places it. */
export function toScreen(c: Camera, p: V3): readonly [number, number] {
  const q: V3 = [p[0] - c.centre[0], p[1], p[2] - c.centre[1]];
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return [c.W / 2 + dot(q, c.right) * c.scale * c.flip, c.groundY - dot(q, c.up) * c.scale];
}

/** Room kept round a movement, body heights: a helmet's top above the nose, a glove, a shoe, the blade's own width. */
const ROOM = { nose: 0.14, top: 0.05, side: 0.06, bottom: 0.07 } as const;
/**
 * The size, the ground and the middle that keep a whole movement in a picture, so nothing is cut off and nobody shifts
 * or grows as it plays: seen from `yaw`, or (null) from wherever round the batter it is turned to.
 */
export function framing(poses: readonly Pose[], size: { W: number; H: number }, yaw: number | null): { scale: number; groundY: number; centre: readonly [number, number] } {
  const points = poses.flatMap((p) => Object.entries(p).flatMap(([part, q]) => (part === "bat_face" || !q ? [] : [q as V3])));
  const spread = (at: (p: V3) => number) => {
    const xs = points.map(at);
    const [lo, hi] = [xs.reduce((a, b) => Math.min(a, b)), xs.reduce((a, b) => Math.max(a, b))];
    return { middle: (lo + hi) / 2, half: (hi - lo) / 2 };
  };
  let centre: readonly [number, number];
  let half: number;
  if (yaw === null) {
    centre = [spread((p) => p[0]).middle, spread((p) => p[2]).middle];
    half = points.reduce((a, p) => Math.max(a, Math.hypot(p[0] - centre[0], p[2] - centre[1])), 0);
  } else {
    const { right } = cameraFor({ ...size, scale: 1, groundY: 0, yaw, pitch: 0, centre: [0, 0] });
    const across = spread((p) => p[0] * right[0] + p[2] * right[2]);
    centre = [right[0] * across.middle, right[2] * across.middle];
    half = across.half;
  }
  const tall = Math.max(points.reduce((a, p) => Math.max(a, p[1]), 0) + ROOM.top, poses.reduce((a, p) => Math.max(a, p.head[1]), 0) + ROOM.nose) + ROOM.bottom;
  const scale = Math.min(size.W / 2 / (half + ROOM.side), size.H / tall);
  return { scale, centre, groundY: size.H - (size.H - tall * scale) / 2 - ROOM.bottom * scale };
}
