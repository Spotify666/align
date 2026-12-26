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

/**
 * How far a hand on the handle bends from its forearm's line, degrees, in any direction (flexion,
 * extension and deviation together). A wrist can go further, but a batter's hands on a handle carry
 * on the line of the forearms, cocked only a little (the owner, 2026-11-17: "right wrist facing
 * upwards, left side wrist downwards, the core human motion logic is missing"), and a tracker's
 * wrist and a two-point bat put the hand anywhere round the grip: this keeps the evidence's hand
 * inside a grip's range. The forearm's own twist (pronation and supination) is separate: it turns
 * the palm, not the hand's line (`palmNormal`, `armTurn`).
 */
export const WRIST = { maxBendDeg: 25 } as const;

/**
 * How far each wrist may bend in the motion fit, degrees (the owner's reference photo, approved
 * 2026-11-28): the top hand firm, its wrist straight, the glove carrying on the forearm's line with
 * the handle across its fingers; the bottom hand keeps the usual range (`WRIST.maxBendDeg`). Its
 * looseness is in the fingers, not the wrist (`mannequin.ts`).
 *
 * `bentBack`: the bottom wrist's range where a take carries its own solved hands (scripts/trace/
 * hold.py). Held straight, the bottom forearm had to turn 170 degrees from its elbow at contact, twice
 * what an arm can (the owner, 2026-12-22: "forearm angle twist still doesn't align… check the right
 * forearm"). In a batter's defence that wrist is bent back behind the handle instead, and the forearm
 * stays inside `ARM_RANGE`.
 */
export const HOLD = { top: 8, bottom: WRIST.maxBendDeg, bentBack: 70 } as const;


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

// ---------- An arm closing on a grip ----------

export interface ArmToGrip {
  elbow: V3;
  wrist: V3;
  /** How far the grip is beyond the arm's reach (zero vector when it reaches). */
  short: V3;
  normal: V3;
  /** The wrist's bend from the forearm's line, degrees, after its limit. */
  bendDeg: number;
}

/**
 * One arm holding the bat at `grip`: the hand runs `GRIP.hand` from the wrist to the grip, the arm
 * reaches from the shoulder. Solved directly, not by iterating: forearm and hand reach together as
 * one bone bent at the wrist by the evidence's own bend (the angle between the hinted forearm and
 * hand: the tracked wrist, or the wrist where it is now; never a fixed angle), held to the wrist's
 * range; then the wrist is placed on that bend, cocked the way the hint is. The elbow bends toward
 * `elbowHint` blended with the body's own preference (`preferred`), by `hintWeight` (the hint's
 * confidence), keeping its side through straight positions (`prevNormal`).
 */
export function armToGrip(o: {
  shoulder: V3;
  upper: number;
  fore: number;
  grip: V3;
  wristHint: V3 | null;
  elbowHint: V3 | null;
  hintWeight: number;
  preferred: V3;
  prevNormal?: V3 | null;
  /** The wrist's largest bend here, degrees (default `WRIST.maxBendDeg`). */
  maxBendDeg?: number;
}): ArmToGrip {
  const { shoulder, upper, fore, grip } = o;
  const H = GRIP.hand;
  const pref = unit(o.preferred) ?? ([0, -1, 0] as V3);
  const hint = o.elbowHint ? unit(sub(o.elbowHint, shoulder)) : null;
  const w = hint ? Math.max(0, Math.min(1, o.hintWeight)) : 0;
  const elbowPole = add(mul(hint ?? pref, w), mul(pref, 1 - w));
  // The wrist's bend, from the hint, within the wrist's range.
  const seen = o.wristHint && o.elbowHint ? angleDeg(sub(o.wristHint, o.elbowHint), sub(grip, o.wristHint)) : 0;
  const beta = (Math.min(seen, (o.maxBendDeg ?? WRIST.maxBendDeg) - 0.01) * Math.PI) / 180;
  const span = Math.sqrt(fore * fore + H * H + 2 * fore * H * Math.cos(beta));
  const r = twoBone(shoulder, upper, span, grip, elbowPole, o.prevNormal ?? null);
  // The wrist on the elbow-to-grip line's bend, toward the hinted wrist (else toward the elbow's pole).
  const wristPole = o.wristHint ? sub(o.wristHint, r.mid) : elbowPole;
  const h = twoBone(r.mid, fore, H, r.end, perpTo(wristPole, unit(sub(r.end, r.mid)) ?? pref));
  return { elbow: r.mid, wrist: h.mid, short: sub(r.end, grip), normal: r.normal, bendDeg: angleDeg(sub(h.mid, r.mid), sub(r.end, h.mid)) };
}

/**
 * The palm's normal for a hand on the handle (unit), pointing out of the palm. Both thumbs lie toward
 * the blade, so the two hands face opposite ways round the handle, as a batter's do: the top hand's
 * back toward the bowler, the bottom hand's palm.
 */
export function palmNormal(wrist: V3, grip: V3, dir: V3, side: GripSide): V3 {
  const hand = unit(sub(grip, wrist)) ?? ([1, 0, 0] as V3);
  const n = unit(cross(hand, dir)) ?? anyPerp(hand);
  return side === "front" ? n : mul(n, -1);
}

/** How a wrist and forearm hold the handle, degrees, as anatomy counts them (either batting side: by role). */
export interface ArmTurn {
  /** The hand bent back at the wrist (toward its own back); negative: bent forward. */
  back: number;
  /** Bent sideways toward the thumb; negative: toward the little finger. */
  side: number;
  /** The forearm turned from its elbow's own bend (0: thumb beside the upper arm); palm-up positive. */
  turn: number;
}
/**
 * What a batter's arms can do, degrees. A forearm turns about 85 either way (AAOS: 80 each), a wrist
 * bends back about 70 and sideways 20 to the thumb and 30 to the little finger. The top wrist is held
 * nearly straight and the bottom one never bends forward: the hold the owner approved (2026-11-28).
 */
export const ARM_RANGE = {
  front: { back: [-8, 8], side: [-8, 8], turn: [-80, 85] },
  back: { back: [0, 65], side: [-30, 20], turn: [-80, 85] },
} as const;

export function armTurn(o: { shoulder: V3; elbow: V3; wrist: V3; grip: V3; dir: V3; side: GripSide }): ArmTurn {
  const D = 180 / Math.PI;
  const d = unit(o.dir) ?? ([0, -1, 0] as V3);
  const hand = unit(sub(o.grip, o.wrist)) ?? ([1, 0, 0] as V3);
  const arm = unit(sub(o.wrist, o.elbow)) ?? hand;
  const thumb = unit(perpTo(d, hand)) ?? anyPerp(hand);
  const palm = o.side === "front" ? cross(hand, thumb) : cross(thumb, hand);
  const bend = unit(perpTo(sub(o.shoulder, o.elbow), arm)) ?? anyPerp(arm);
  const near = unit(perpTo(thumb, arm)) ?? bend;
  const turn = Math.atan2(dot(near, cross(arm, bend)), dot(near, bend)) * D;
  return {
    back: Math.atan2(dot(arm, palm), dot(arm, hand)) * D,
    side: -Math.asin(Math.min(1, Math.max(-1, dot(arm, thumb)))) * D,
    turn: o.side === "front" ? -turn : turn,
  };
}

/** How far an arm is past what a batter's can do, degrees (0: within `ARM_RANGE`). */
export function armStrain(o: Parameters<typeof armTurn>[0]): number {
  const a = armTurn(o);
  return Math.max(...(["back", "side", "turn"] as const).map((k) => Math.max(0, a[k] - ARM_RANGE[o.side][k][1], ARM_RANGE[o.side][k][0] - a[k])));
}

/**
 * One arm holding a bat nobody filmed (the shot-model editor): the wrist and the elbow placed near
 * where they are now, moved only as far as a real arm needs. The wrist may sit anywhere a hand's
 * length from the grip and the elbow may swing round the line from the shoulder to the wrist; of all
 * those, the ones kept are inside `ARM_RANGE`, cross the handle as a closed hand does, face the way
 * their hand faces round the handle, and leave the elbow hanging the way it prefers. Until 2026-12-22
 * the hand simply carried on the forearm's line, and at contact the bottom forearm was turned 150
 * degrees from its elbow, which no arm can do (the owner: "check for the right forearm").
 *
 * Solved by damped least squares from where the arm is now, so dragging moves it smoothly (`follow`);
 * for a bat just put in the hands, when no natural hold is near, it looks for one from the other ways
 * an arm could come.
 */
export function naturalArm(o: {
  shoulder: V3;
  upper: number;
  fore: number;
  grip: V3;
  dir: V3;
  /** Which way the blade looks, where known: the palms go with it. Null: the hands settle it (`faceFromHands`). */
  face: V3 | null;
  side: GripSide;
  wristHint: V3;
  elbowHint: V3;
  preferred: V3;
  /** Being dragged: only follow from where the arm is, never look for another way round (it would jump). */
  follow?: boolean;
}): ArmToGrip {
  const H = GRIP.hand;
  const range = ARM_RANGE[o.side];
  const pref = unit(o.preferred) ?? ([0, -1, 0] as V3);
  // The way the palm looks when the hold is as taught. Unknown, only a bat hanging down says it: a
  // defence shows the ball its face; up in the backlift a batter's blade opens as far as the hands take it.
  const face = o.face ?? restFace(o.dir);
  const role = o.side === "front" ? mul(face, -1) : face;
  const told = o.face ? 1 : Math.max(0, -(unit(o.dir)?.[1] ?? 0)) ** 2;
  type State = { hand: V3; pole: V3 };
  const place = (s: State) => {
    const wrist = sub(o.grip, mul(s.hand, H));
    const r = twoBone(o.shoulder, o.upper, o.fore, wrist, s.pole);
    return { elbow: r.mid, wrist: r.end, short: sub(r.end, wrist), normal: r.normal };
  };
  const past = (x: number, [lo, hi]: readonly [number, number]) => Math.max(0, x - hi) + Math.min(0, x - lo);
  const errors = (s: State): number[] => {
    const p = place(s);
    const a = armTurn({ ...o, elbow: p.elbow, wrist: p.wrist });
    const cross_ = angleDeg(s.hand, o.dir);
    const facing = angleDeg(palmNormal(p.wrist, add(p.wrist, s.hand), o.dir, o.side), role);
    const hang = unit(perpTo(sub(p.elbow, o.shoulder), unit(sub(p.wrist, o.shoulder)) ?? pref)) ?? pref;
    return [
      past(a.back, range.back) / 2.5, past(a.side, range.side) / 2.5, past(a.turn, range.turn) / 4,
      past(cross_, [38, 120]) / 4, (told * past(facing, [0, 50])) / 12, (told * facing) / 120,
      a.turn / 150,
      ...mul(sub(p.wrist, o.wristHint), 1 / 0.07), ...mul(sub(p.elbow, o.elbowHint), 1 / 0.09),
      angleDeg(hang, pref) / 90,
      ...mul(p.short, 1 / 0.004),
    ];
  };
  const cost = (e: number[]) => e.reduce((t, x) => t + x * x, 0);
  const moved = (s: State, x: readonly number[]): State => {
    const u = anyPerp(s.hand);
    const v = cross(s.hand, u);
    const hand = unit(add(s.hand, add(mul(u, x[0]!), mul(v, x[1]!))))!;
    const axis = unit(sub(sub(o.grip, mul(hand, H)), o.shoulder)) ?? pref;
    const pole = unit(perpTo(s.pole, axis)) ?? anyPerp(axis);
    return { hand, pole: rotate(pole, axis, x[2]!) };
  };
  const settle = (s0: State): { s: State; c: number } => {
    let s = moved(s0, [0, 0, 0]);
    let e = errors(s);
    let c = cost(e);
    let damp = 0.05;
    for (let i = 0; i < 40 && damp < 1e6; i++) {
      const J = [0, 1, 2].map((k) => {
        const x = [0, 0, 0];
        x[k] = 1e-4;
        const f = errors(moved(s, x));
        return f.map((y, n) => (y - e[n]!) / 1e-4);
      });
      const A = J.map((a) => J.map((b) => a.reduce((t, y, n) => t + y * b[n]!, 0)));
      const g = J.map((a) => a.reduce((t, y, n) => t + y * e[n]!, 0));
      const step = solve3(A.map((row, k) => row.map((y, n) => (k === n ? y * (1 + damp) + 1e-6 : y))), g).map((y) => Math.max(-0.35, Math.min(0.35, -y)));
      const next = moved(s, step);
      const f = errors(next);
      const cn = cost(f);
      if (cn < c) {
        const gain = c - cn;
        [s, e, c] = [next, f, cn];
        damp = Math.max(1e-4, damp / 4);
        if (gain < 1e-9) break;
      } else damp *= 5;
    }
    return { s, c };
  };
  const line = (from: V3) => unit(sub(o.grip, from)) ?? ([1, 0, 0] as V3);
  // The way the elbow bends off its own arm's line: measured there, so a nearly straight arm keeps its side when it swings.
  const bend = sub(o.elbowHint, o.shoulder);
  const now: State = { hand: line(o.wristHint), pole: unit(perpTo(bend, unit(sub(o.wristHint, o.shoulder)) ?? pref)) ?? bend };
  let best = settle(now);
  if (!o.follow && best.c > NATURAL)
    for (const hand of [line(o.elbowHint), unit(perpTo(cross(role, o.dir), o.dir)) ?? now.hand, unit(add(cross(o.dir, role), o.dir)) ?? now.hand, unit(add(cross(role, o.dir), o.dir)) ?? now.hand])
      for (const pole of [now.pole, pref, cross(pref, sub(o.grip, o.shoulder)), cross(sub(o.grip, o.shoulder), pref)]) {
        const t = settle({ hand, pole });
        if (t.c < best.c - 0.5) best = t;
      }
  let s = best.s;
  if (o.follow) {
    // Followed, an arm comes round to a better hold over a few steps of the drag, never in one.
    const from = moved(now, [0, 0, 0]);
    const axis = unit(sub(sub(o.grip, mul(s.hand, H)), o.shoulder)) ?? pref;
    const pole0 = unit(perpTo(from.pole, axis)) ?? s.pole;
    const swing = Math.atan2(dot(cross(pole0, s.pole), axis), dot(pole0, s.pole));
    const share = Math.min(1, FOLLOW.hand / Math.max(1e-9, angleDeg(from.hand, s.hand)), FOLLOW.elbow / Math.max(1e-9, (Math.abs(swing) * 180) / Math.PI));
    if (share < 1) s = moved({ hand: slerpDir(from.hand, s.hand, share), pole: rotate(pole0, axis, swing * share) }, [0, 0, 0]);
  }
  const p = place(s);
  const grip = sub(o.grip, mul(p.short, -1));
  return { ...p, bendDeg: angleDeg(sub(p.wrist, p.elbow), sub(grip, p.wrist)) };
}
/**
 * Which way the blade looks, from the hands holding it: the bottom palm looks the way the face does and
 * the top hand's back does (`palmNormal`), so the blade turns with the hands. Null if they don't say.
 */
export function faceFromHands(dir: V3, handle: V3, wrists: Record<GripSide, V3>): V3 | null {
  const d = unit(dir);
  if (!d) return null;
  const by = (s: GripSide) => unit(perpTo(palmNormal(wrists[s], gripPoint(handle, d, s), d, s), d)) ?? ([0, 0, 0] as V3);
  const sum = sub(by("back"), by("front"));
  return len(sum) > 0.2 ? unit(sum) : null;
}

/** The most a hand turns on the handle, and an elbow swings, in one step of a drag (degrees). */
const FOLLOW = { hand: 12, elbow: 12 } as const;
/** Below this, an arm from where it is now is natural enough to leave the other ways untried. */
const NATURAL = 6;
/** Three equations in three unknowns (Cramer's rule; zero where they don't settle it). */
function solve3(A: number[][], b: number[]): number[] {
  const det = (m: number[][]) => m[0]![0]! * (m[1]![1]! * m[2]![2]! - m[1]![2]! * m[2]![1]!) - m[0]![1]! * (m[1]![0]! * m[2]![2]! - m[1]![2]! * m[2]![0]!) + m[0]![2]! * (m[1]![0]! * m[2]![1]! - m[1]![1]! * m[2]![0]!);
  const d = det(A);
  if (Math.abs(d) < 1e-18) return [0, 0, 0];
  return [0, 1, 2].map((k) => det(A.map((row, i) => row.map((y, n) => (n === k ? b[i]! : y)))) / d);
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
