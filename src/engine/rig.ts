// The one body-and-bat rig every figure in Aline is solved with: the shot-model editor
// (placeBat, dragHandle), the fitted motion of a real or generated take
// (src/lib/motion), and the drawing of the gloves on the handle (src/lib/mannequin.ts). Asked for
// on 2026-11-18: "one motion system for any cricket batting shot… the same human skeleton,
// equipment model, camera model and physical constraints as every other shot".
//
// What this file is, and is not:
// - Pure geometry: two bones reaching for a target with a stable bend direction, an arm closing on
//   a grip of the bat, the bat as one rigid body with its grip anchors. Units: body heights. Axes:
//   forward (toward the bowler), up, across (toward the off side), as everywhere in the engine.
// - It is NOT part of the analysis: `analyze` never reads it (tests/rig.test.ts), and nothing in it
//   is an engine threshold. Its sizes and limits are a drawing's and a rig's (an adult's hand, a
//   full-size bat, a wrist's range), not measures.
// - It never decides how a shot is played. Where the footage says where an elbow or a wrist is, the
//   rig follows it; it only fills in what one camera can't see, and says what it filled in.

export type V3 = readonly [number, number, number];

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const mid = (a: V3, b: V3): V3 => mul(add(a, b), 0.5);
export const lerp = (a: V3, b: V3, t: number): V3 => add(a, mul(sub(b, a), t));
export const unit = (a: V3): V3 | null => {
  const l = len(a);
  return l > 1e-9 ? mul(a, 1 / l) : null;
};
export const distance = (a: V3, b: V3) => len(sub(a, b));
/** `a` with its part along unit `axis` taken out. */
export const perpTo = (a: V3, axis: V3): V3 => sub(a, mul(axis, dot(a, axis)));
/** The angle between two directions, degrees. */
export const angleDeg = (a: V3, b: V3) => {
  const ua = unit(a);
  const ub = unit(b);
  if (!ua || !ub) return 0;
  return (Math.acos(Math.min(1, Math.max(-1, dot(ua, ub)))) * 180) / Math.PI;
};
/** Some direction square to `a`. */
const anyPerp = (a: V3): V3 => unit(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]))!;

/** Turns `v` about unit `axis` by `rad` (Rodrigues). */
export function rotate(v: V3, axis: V3, rad: number): V3 {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return add(add(mul(v, c), mul(cross(axis, v), s)), mul(axis, dot(axis, v) * (1 - c)));
}
/** Spherical interpolation between two directions (unit result). */
export function slerpDir(a: V3, b: V3, t: number): V3 {
  const ua = unit(a) ?? [0, -1, 0];
  const ub = unit(b) ?? ua;
  const c = Math.min(1, Math.max(-1, dot(ua, ub)));
  const th = Math.acos(c);
  if (th < 1e-6) return ua;
  const axis = unit(cross(ua, ub)) ?? anyPerp(ua);
  return rotate(ua, axis, th * t);
}

// ---------- The bat and the grip ----------

/**
 * A full-size bat (86 cm) on a 175 cm batter, in body heights: from the handle point (where the two
 * gloves meet) to the toe, the handle above it, the blade's length, width and depth. A rig's sizes.
 */
export const BAT = { handsToToe: 0.43, aboveHands: 0.06, blade: 0.32, width: 0.062, depth: 0.034 } as const;

/**
 * Where each hand holds the handle, and the hand itself (body heights): the top hand's grip
 * `top` above the handle point and the bottom hand's `bottom` below it (the two gloves touching),
 * each wrist `hand` back from its grip. The solver places the wrists against these anchors and the
 * gloves are drawn on the same anchors (`gripPoint`): one source, so they can't disagree.
 */
export const GRIP = { top: 0.03, bottom: 0.035, hand: 0.05 } as const;

export type GripSide = "front" | "back";
/** Which hands hold the bat: both, one, or none (released). Annotated per shot, never guessed. */
export type GripState = "both" | "top" | "bottom" | "none";
export const holds = (state: GripState, side: GripSide) => state === "both" || (side === "front" ? state === "top" : state === "bottom");

/** Where a hand's grip is on the handle (the top hand is the front wrist's). */
export function gripPoint(handle: V3, dir: V3, side: GripSide): V3 {
  return add(handle, mul(dir, side === "front" ? -GRIP.top : GRIP.bottom));
}

/**
 * Where the bat's handle point is when only the arms are known: in the two hands, each a hand's length
 * on from its wrist along its forearm. Between the wrists themselves (until 2026-12-22) the bat hung
 * a hand's length out of both hands.
 */
export function handleInHands(arms: { front: { elbow: V3; wrist: V3 }; back: { elbow: V3; wrist: V3 } }): V3 {
  const hand = (s: GripSide) => add(arms[s].wrist, mul(unit(sub(arms[s].wrist, arms[s].elbow)) ?? ([0, -1, 0] as V3), GRIP.hand));
  return mul(add(hand("front"), hand("back")), 0.5);
}

/** Turns `v` the way the shortest turn takes direction `from` to direction `to` (a frame carried along, no twist added). */
export function carry(v: V3, from: V3, to: V3): V3 {
  const a = unit(from);
  const b = unit(to);
  if (!a || !b) return v;
  const axis = unit(cross(a, b));
  if (!axis) return v;
  return rotate(v, axis, Math.acos(Math.min(1, Math.max(-1, dot(a, b)))));
}
/** Down and behind the batter, where a bat rests between the backlift and the ball, and the face it has there. */
const REST: V3 = [-Math.SQRT1_2, -Math.SQRT1_2, 0];
const REST_FACE: V3 = [Math.SQRT1_2, -Math.SQRT1_2, 0];
/**
 * The hitting face's direction when nothing says which way it looks: toward the bowler with the
 * blade down, carried round with the bat's swing and never twisted. "Always toward the bowler"
 * (until 2026-12-22) has no answer as the bat passes horizontal: the face, and the gloves drawn
 * from it, turned right over there in one step (177 degrees in 1/240 s on the home page). Carried
 * from the rest position the answer is smooth for every way a bat points but one: forward and up,
 * away from any defence.
 */
export const restFace = (dir: V3): V3 => {
  const d = unit(dir) ?? ([0, -1, 0] as V3);
  return unit(perpTo(carry(REST_FACE, REST, d), d)) ?? anyPerp(d);
};

/** The bat's frame: along (handle to toe), the hitting face's normal (as given, else `restFace`), and across the blade. */
export function batFrame(dir: V3, face: V3 | null = null): { along: V3; face: V3; across: V3 } {
  const along = unit(dir) ?? ([0, -1, 0] as V3);
  const f = (face && unit(perpTo(face, along))) || restFace(along);
  return { along, face: f, across: unit(cross(along, f)) ?? anyPerp(along) };
}

// ---------- Two bones ----------

/**
 * How straight (1 - the middle joint's offset from the root-to-end line, as a share of the first
 * bone) a limb must be before its bend stays in the plane it was in, whatever the pole says:
 * 0.7, an elbow about 5 cm off the line on an adult, within a phone tracker's noise at the elbow.
 */
export const STRAIGHT = 0.7;

export interface Reach {
  mid: V3;
  end: V3;
  /** Whether the end got to the target (false: as far toward it as the bones go). */
  reached: boolean;
  /** The bend plane's normal (unit): root→end × root→mid. Kept steady from frame to frame. */
  normal: V3;
}

/**
 * Two bones of lengths `a` and `b` from `root` reaching for `target`: the end goes to the target or
 * as far toward it as the bones go, never past. The middle joint (elbow, knee) bends toward `pole`.
 * Near full extension the pole says little, so the bend keeps the side it was on (`prevNormal`):
 * an elbow or a knee never flips through the straight position.
 */
export function twoBone(root: V3, a: number, b: number, target: V3, pole: V3, prevNormal: V3 | null = null): Reach {
  const span = sub(target, root);
  const dir = unit(span) ?? ([0, -1, 0] as V3);
  const want = len(span);
  const d = Math.min(Math.max(want, Math.abs(a - b) + 1e-6), a + b - 1e-6);
  const x = (a * a - b * b + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(a * a - x * x, 0));
  let perp = unit(perpTo(pole, dir));
  if (prevNormal) {
    // The pole's direction implied by the previous bend plane, in this frame.
    const fromPrev = unit(cross(prevNormal, dir));
    const straightness = 1 - h / Math.max(a, 1e-9); // 0 bent square, 1 straight
    // Nearly straight, the bend's direction isn't seen: it stays in the plane it was in.
    if (fromPrev && (!perp || straightness > STRAIGHT)) perp = fromPrev;
  }
  if (!perp) perp = anyPerp(dir);
  const m = add(add(root, mul(dir, x)), mul(perp, h));
  const e = add(root, mul(dir, d));
  const normal = unit(cross(sub(e, root), sub(m, root))) ?? prevNormal ?? anyPerp(dir);
  return { mid: m, end: e, reached: Math.abs(want - d) < 1e-4, normal };
}

// ---------- Points held at fixed distances ----------

/** The point `r` from `c` nearest `p`. */
export function onSphere(c: V3, r: number, p: V3): V3 {
  return add(c, mul(unit(sub(p, c)) ?? ([0, 1, 0] as V3), r));
}
/**
 * The point `r1` from `c1` and `r2` from `c2` nearest `p` (on the circle where the two spheres
 * meet); where they don't meet, the nearest point between them on their line. Used to hang an
 * ankle above a foot planted at its heel and toe, so both stay exactly where they are planted.
 */
export function onTwoSpheres(c1: V3, r1: number, c2: V3, r2: number, p: V3): V3 {
  const axisV = sub(c2, c1);
  const d = len(axisV);
  const axis = unit(axisV);
  if (!axis || d > r1 + r2 || d < Math.abs(r1 - r2)) return axis ? add(c1, mul(axis, Math.max(0, Math.min(d, (d * d + r1 * r1 - r2 * r2) / (2 * d))))) : onSphere(c1, r1, p);
  const x = (d * d + r1 * r1 - r2 * r2) / (2 * d);
  const h = Math.sqrt(Math.max(0, r1 * r1 - x * x));
  const centre = add(c1, mul(axis, x));
  const toward = unit(perpTo(sub(p, centre), axis)) ?? anyPerp(axis);
  return add(centre, mul(toward, h));
}

// ---------- A foot as one solid piece ----------

/** A foot in a shoe: how long its sole is from heel to toe, where the ankle joint is over it (along from the heel, up), and how far over the sole a tracker marks the heel. Body heights. */
export interface FootShape {
  sole: number;
  ankle: readonly [number, number];
  heelMark: number;
}
/**
 * A person's foot, as shares of its sole. The heel's mark is at the back of the shoe, not under it: on the owner's clip
 * both feet, standing still, read 5 cm higher at the heel than at the toe.
 */
export const FOOT = { ankle: [0.26, 0.43], heelMark: 0.21, soles: [0.125, 0.145] } as const;
export const footOf = (sole: number): FootShape => ({ sole, ankle: [FOOT.ankle[0] * sole, FOOT.ankle[1] * sole], heelMark: FOOT.heelMark * sole });

type SeenFoot = { ankle: V3; heel: V3; toe: V3 };
/** Which way a foot points (heel to toe), and how far it is rolled onto its edge (radians), as a back foot is when its heel comes up. */
export interface FootWay {
  way: V3;
  roll: number;
}
/** How much a distance along the line of sight counts beside one across the picture, when it is only a guess. */
const GUESSED = 0.3;
/** How far a foot rolls (radians), and what a radian of it costs beside a body height out of place: 20 degrees is worth 1 cm. */
const ROLL = { most: 0.55, cost: 0.016 } as const;

/** The foot pointing that way, as near as it can be to its three marks. */
export function footAt(seen: SeenFoot, shape: FootShape, foot: FootWay): SeenFoot {
  const over = rotate(unit(perpTo([0, 1, 0], foot.way)) ?? [0, 1, 0], foot.way, foot.roll);
  const at = (along: number, up: number) => add(mul(foot.way, along), mul(over, up));
  const [ankle, mark, toe] = [at(shape.ankle[0], shape.ankle[1]), at(0, shape.heelMark), at(shape.sole, 0)];
  const heel = mul(add(add(sub(seen.ankle, ankle), sub(seen.heel, mark)), sub(seen.toe, toe)), 1 / 3);
  return { ankle: add(heel, ankle), heel, toe: add(heel, toe) };
}

/**
 * Which way a foot points. One camera sees how far a foot reaches across its picture and only guesses how much
 * of it points at the lens (`sight`: the line of sight; null when depth was measured), so a foot that looks short in the
 * picture is one turned toward the camera or away, on the side the guess says; it is never a short foot.
 */
export function footWay(seen: SeenFoot, shape: FootShape, sight: V3 | null, from: FootWay | null = null): FootWay {
  // The three marks from their own middle: where the foot is falls out, so only its turn is looked for. Plain numbers, not
  // points: this runs a few hundred times for each foot in each frame of a clip, on a phone.
  const middle = mul(add(add(seen.ankle, seen.heel), seen.toe), 1 / 3);
  const [[ax, ay, az], [hx, hy, hz], [tx, ty, tz]] = [sub(seen.ankle, middle), sub(seen.heel, middle), sub(seen.toe, middle)];
  const [along, up] = [(shape.ankle[0] + shape.sole) / 3, (shape.ankle[1] + shape.heelMark) / 3];
  const [a1, a2, h2, t1] = [shape.ankle[0] - along, shape.ankle[1] - up, shape.heelMark - up, shape.sole - along];
  const [sx, sy, sz] = sight ?? [0, 0, 0];
  const less = 1 - GUESSED * GUESSED;
  const off = (yaw: number, pitch: number, roll: number) => {
    if (Math.abs(roll) > ROLL.most) return Infinity;
    const [cy, siny, cp, sp, cr, sr] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
    // Along the foot, and up from its sole.
    const wx = cp * cy, wy = sp, wz = cp * siny;
    const f = cp < 0 ? -1 : 1;
    const ox = f * (-sp * cy * cr - siny * sr), oy = f * cp * cr, oz = f * (-sp * siny * cr + cy * sr);
    let sum = (ROLL.cost * roll) ** 2;
    const one = (x: number, y: number, z: number) => {
      const deep = x * sx + y * sy + z * sz;
      sum += x * x + y * y + z * z - deep * deep * less;
    };
    one(wx * a1 + ox * a2 - ax, wy * a1 + oy * a2 - ay, wz * a1 + oz * a2 - az);
    one(-wx * along + ox * h2 - hx, -wy * along + oy * h2 - hy, -wz * along + oz * h2 - hz);
    one(wx * t1 - ox * up - tx, wy * t1 - oy * up - ty, wz * t1 - oz * up - tz);
    return sum;
  };
  const guess = unit(sub(seen.toe, sub(seen.heel, [0, shape.heelMark, 0]))) ?? [1, 0, 0];
  const starts: FootWay[] = [{ way: guess, roll: 0 }];
  if (sight) {
    const flat = perpTo(guess, sight);
    const rest = Math.sqrt(Math.max(0, 1 - Math.min(1, dot(flat, flat))));
    starts.push({ way: add(flat, mul(sight, rest)), roll: 0 }, { way: add(flat, mul(sight, -rest)), roll: 0 });
  }
  if (from) starts.push(from);
  let best = [0, 0, 0, Infinity];
  for (const { way, roll } of starts) {
    let [yaw, pitch, turn] = [Math.atan2(way[2], way[0]), Math.asin(Math.max(-1, Math.min(1, way[1]))), roll];
    let now = off(yaw, pitch, turn);
    for (let step = 0.3; step > 0.004; step /= 2) {
      for (let moved = true; moved; ) {
        moved = false;
        for (let k = 0; k < 6; k++) {
          const d = k % 2 ? -step : step;
          const [y, p, r] = [k < 2 ? yaw + d : yaw, k > 1 && k < 4 ? pitch + d : pitch, k > 3 ? turn + d : turn];
          const o = off(y, p, r);
          if (o < now - 1e-12) [yaw, pitch, turn, now, moved] = [y, p, r, o, true];
        }
      }
    }
    if (now < best[3]!) best = [yaw, pitch, turn, now];
  }
  const [yaw, pitch, roll] = best as [number, number, number, number];
  return { way: [Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw)], roll };
}
