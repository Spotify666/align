// How a batter's two hands hold the bat, and the arms that go with them: the one hold every figure in Aline
// is given. The owner, 2026-12-26, of the hands on the drawn batter: "Hands are distorted. They don't look
// aligned based on body movement and dynamics." They were: each wrist had been put a hand's length
// from the handle, wherever a camera or a script had it, and a hand was then turned to meet the bat, so wrists bent
// further than a wrist can. A body doesn't work that way round. The hands are fixed on the handle; when the
// bat turns they turn with it; the forearms carry the hands, and the elbows go where that puts them.
//
// The hand on the handle, from anatomy and as it is coached:
// - the handle lies diagonally across the hand, from the root of the first finger to the heel of the palm;
// - both thumbs are toward the blade, and the V between each thumb and first finger runs down the back of the
//   handle between its spine and its outside edge: so the back of the top hand looks toward mid-off, and
//   the palm of the bottom one the same way;
// - the top wrist is firm; the bottom one is bent back behind the handle.
//
// `holdBat` finds the hold a person's arms can make that is nearest to what was seen, each arm's bones keeping
// their lengths, no wrist or forearm past what one can do and no arm through the chest; `holdThrough` does it for a
// whole movement, smoothly. What was seen counts by how well it was seen: one camera sees where a hand is in its
// picture and only guesses how near it is, so there the hold decides.
//
// Drawing only: read by no part of the analysis (tests/hold.test.ts). Pure: the same pose gives the same hold.
// Units: body heights. Axes: forward, up, across to the off side, so the top hand is always built as a
// right-hander's left hand, and a left-hander's hold is the same by role, never a mirrored picture.

import type { Pose } from "./pose-model";
import { BAT, add, angleDeg, batFrame, carry, cross, distance, dot, gripPoint, len, lerp, mid, mul, perpTo, restFace, rotate, sub, twoBone, unit, type GripSide, type V3 } from "./rig";

const DEG = 180 / Math.PI;
const SIDES = ["front", "back"] as const;
export type Both<T> = Record<GripSide, T>;
const both = <T>(f: (s: GripSide) => T): Both<T> => ({ front: f("front"), back: f("back") });

// ---------- A hand on the handle ----------

/** A gloved hand closed on a handle: from the wrist to the handle's middle, along the hand and out of its palm (body heights). */
export const HAND = { reach: 0.055, deep: 0.0175 } as const;
/** From the wrist to the middle of the handle, straight. */
export const HAND_SIZE = Math.hypot(HAND.reach, HAND.deep);

/** A hand's own directions: along it from the wrist to the knuckles, out of its palm, and toward its thumb. */
export interface Hand {
  along: V3;
  palm: V3;
  thumb: V3;
}

/**
 * What each hand does, degrees: the range it is kept in, and where it rests. `round`: which way the back of the top
 * hand, or the palm of the bottom one, looks round the handle, from the bat's face toward its outside edge.
 * `lie`: how far the handle is from square across the hand. `back`: the hand bent back at the wrist. `side`: bent toward
 * the thumb (below nothing: toward the little finger). `turn`: the forearm turned from its elbow's own bend.
 * Wrists: 60 to 70 back and forward, 20 to the thumb, 30 to 35 to the little finger, a little less with a fist
 * closed; forearms 80 to 85 either way (AAOS).
 */
export const ABLE = {
  front: { round: [25, 85], lie: [6, 32], back: [-25, 40], side: [-34, 14], turn: [-80, 85] },
  back: { round: [25, 85], lie: [0, 32], back: [-12, 62], side: [-34, 16], turn: [-80, 85] },
} as const satisfies Both<Record<string, readonly [number, number]>>;
const RESTS = { front: { round: 50, lie: 20, back: 4, side: -12 }, back: { round: 50, lie: 14, back: 22, side: -6 } } as const;

/** The hand closed on a handle that points `dir` (toward the toe) under a face looking `face`, turned `round` and lying `lie` degrees. */
export function handOn(dir: V3, face: V3, side: GripSide, round: number, lie: number): Hand {
  const flat = add(mul(face, Math.cos(round / DEG)), mul(cross(dir, face), Math.sin(round / DEG)));
  const palm = side === "front" ? mul(flat, -1) : flat;
  const square = side === "front" ? cross(dir, palm) : cross(palm, dir);
  const [c, s] = [Math.cos(lie / DEG), Math.sin(lie / DEG)];
  return { along: add(mul(square, c), mul(dir, s)), palm, thumb: sub(mul(dir, c), mul(square, s)) };
}
const wristOf = (grip: V3, h: Hand): V3 => sub(grip, add(mul(h.along, HAND.reach), mul(h.palm, HAND.deep)));

/** The hand that holds the handle at `grip` from a wrist that is there: a wrist's place says how its hand lies. */
export function handAt(o: { wrist: V3; grip: V3; dir: V3; side: GripSide }): Hand {
  const dir = unit(o.dir) ?? ([0, -1, 0] as V3);
  const line = unit(sub(o.grip, o.wrist)) ?? ([1, 0, 0] as V3);
  const lie = Math.asin(Math.min(0.94, Math.max(-0.94, (dot(line, dir) * HAND_SIZE) / HAND.reach))) * DEG;
  // How the hand lies is settled; what is left is how it is turned round the handle.
  const [c, s] = [Math.cos(lie / DEG) * HAND.reach, HAND.deep];
  const out = unit(perpTo(line, dir)) ?? unit(perpTo([1, 0, 0], dir)) ?? ([0, 0, 1] as V3);
  const round = cross(dir, out);
  const by = Math.hypot(c, s);
  // The hand's line, square to the handle, is `out` turned back by as much as the palm stands off it.
  const way = o.side === "front" ? 1 : -1;
  const square = add(mul(out, c / by), mul(round, (way * s) / by));
  const palm = o.side === "front" ? cross(square, dir) : cross(dir, square);
  const [cl, sl] = [Math.cos(lie / DEG), Math.sin(lie / DEG)];
  return { along: add(mul(square, cl), mul(dir, sl)), palm, thumb: sub(mul(dir, cl), mul(square, sl)) };
}

/** How a wrist and a forearm stand, degrees, as anatomy counts them (`ABLE`). */
export function armStands(side: GripSide, arm: { shoulder: V3; elbow: V3; wrist: V3 }, hand: Hand): { back: number; side: number; turn: number } {
  const line = unit(sub(arm.wrist, arm.elbow)) ?? hand.along;
  const bend = unit(perpTo(sub(arm.shoulder, arm.elbow), line)) ?? hand.thumb;
  const near = unit(perpTo(hand.thumb, line)) ?? bend;
  const turn = Math.atan2(dot(near, cross(line, bend)), dot(near, bend)) * DEG;
  return {
    back: Math.atan2(dot(line, hand.palm), dot(line, hand.along)) * DEG,
    side: -Math.asin(Math.min(1, Math.max(-1, dot(line, hand.thumb)))) * DEG,
    turn: side === "front" ? -turn : turn,
  };
}
const past = (x: number, [lo, hi]: readonly [number, number]) => Math.max(0, x - hi) + Math.min(0, x - lo);
/** The hold is looked for this far inside what a wrist and a forearm can do (degrees): nobody bats at the very end of a joint. */
const SPARE = 7;
const within = ([lo, hi]: readonly [number, number]): readonly [number, number] => [lo + SPARE, hi - SPARE];
/** How far past what an arm can do this one is, degrees (0: a person could hold it so). */
export function strain(side: GripSide, arm: { shoulder: V3; elbow: V3; wrist: V3 }, grip: V3, dir: V3): number {
  const a = armStands(side, arm, handAt({ wrist: arm.wrist, grip, dir, side }));
  return Math.max(...(["back", "side", "turn"] as const).map((k) => Math.abs(past(a[k], ABLE[side][k]))));
}

// ---------- The hold nearest to what was seen ----------

/** One moment, as it was seen or placed. */
export interface Seen {
  shoulders: Both<V3>;
  hips: V3;
  elbows: Both<V3>;
  wrists: Both<V3>;
  /** Each arm's own bones, upper and lower, the same all through a movement. */
  bones: Bones;
  /** `dir` is a whole direction, or only the part of one a camera saw: shorter than 1 where the bat points toward the lens or away from it. */
  bat: { handle: V3; dir: V3; face?: V3 | null };
  /** How well each elbow and wrist was seen, 0 to 1 (1 when not said). */
  sure?: { elbows: Both<number>; wrists: Both<number> };
}
export type Bones = Both<readonly [number, number]>;
/** How sure each thing seen is: one standard deviation, in centimetres on an adult or in degrees. */
export interface Trust {
  /** The line of sight of the one camera there was: along it everything is `deep` times less sure. Null: seen all round. */
  sight: V3 | null;
  deep: number;
  handle: number;
  lean: number;
  face: number;
  /** How closely the bat is kept straight where nobody saw its face (`STRAIGHT`). */
  straight: number;
  arms: number;
  /** The same for the wrists alone, where they were seen better than the elbows (`arms` when not said). */
  wrists?: number;
  /** How firmly each moment stays by the one before it, 0 for not at all (`FOLLOWS` when not said). */
  steady?: number;
}
/** What the bat and both hands do at one moment, in terms that stay true as the body moves: what `reachFor` builds the arms from. */
export interface Hold {
  handle: V3;
  dir: V3;
  face: V3;
  round: Both<number>;
  lie: Both<number>;
  /** The way each elbow bends off the line from its shoulder to its wrist. */
  pole: Both<V3>;
}
export interface Held {
  arms: Both<{ elbow: V3; wrist: V3; hand: Hand }>;
  handle: V3;
  dir: V3;
  face: V3;
}

/** The arms that make a hold from these shoulders, and how far (and which way) each falls short of its hand's place on the handle. */
export function reachFor(h: Hold, shoulders: Both<V3>, bones: Bones): Held & { short: Both<V3> } {
  const arms = both((s) => {
    const hand = handOn(h.dir, h.face, s, h.round[s], h.lie[s]);
    const wrist = wristOf(gripPoint(h.handle, h.dir, s), hand);
    const r = twoBone(shoulders[s], bones[s][0], bones[s][1], wrist, h.pole[s]);
    return { elbow: r.mid, wrist, hand, short: sub(r.end, wrist) };
  });
  return { arms, handle: h.handle, dir: h.dir, face: h.face, short: both((s) => arms[s].short) };
}
/** How far off straight an arm at full reach still is (degrees): nobody holds a bat with a locked elbow, and one a tracker puts there trembles. */
const SOFT = 15;
/** A hold these arms can reach: where either hand would be out of reach, the bat comes to the hands. No arm is ever made longer. */
function withinReach(h: Hold, shoulders: Both<V3>, bones: Bones): { hold: Hold; arms: Held["arms"] } {
  let hold = h;
  let held = reachFor(hold, shoulders, bones);
  const longest = both((s) => Math.sqrt(bones[s][0] ** 2 + bones[s][1] ** 2 + 2 * bones[s][0] * bones[s][1] * Math.cos(SOFT / DEG)));
  for (let i = 0; i < 60; i++) {
    const short = both((s) => {
      const back = sub(shoulders[s], held.arms[s].wrist);
      const over = len(back) - longest[s];
      return over > 1e-5 ? mul(unit(back)!, over) : null;
    });
    const out = SIDES.filter((s) => short[s]);
    if (!out.length) break;
    const by = mul(out.reduce<V3>((t, s) => add(t, short[s]!), [0, 0, 0]), 1 / out.length);
    hold = { ...hold, handle: add(hold.handle, by) };
    held = reachFor(hold, shoulders, bones);
  }
  return { hold, arms: held.arms };
}

const CM = 1 / 175;
/**
 * How closely a bat whose face nobody saw is kept straight (`restFace`), degrees. The owner, 2026-12-27: "Opening the face of bat even before attempting to shot. It's incorrect." With
 * nothing said, the wrists' own ease chose, and it chose a face turned well open from the stance on.
 */
export const STRAIGHT = 6;
/** An elbow neither locks straight nor folds shut (degrees, 180 straight). */
const ELBOW = [40, 160] as const;
/** The chest an arm goes round: half its width and half its depth with an arm's own thickness, body heights. */
const CHEST = { wide: 0.112, deep: 0.088 } as const;

/** The unknowns, in order: the handle moved (cm), the bat leaned two ways, its face turned, then for each hand round, lie, and its elbow swung (degrees). */
const N = 12;
/** How many of them are one hand's own. */
const HANDS = 3;
/** How far each is moved to see what it does. */
const NUDGE = 0.02;

function problem(seen: Seen, trust: Trust, was: Hold, steady: number) {
  const dir0 = was.dir;
  const sight = trust.sight ?? ([0, 0, 1] as V3);
  const tip = unit(perpTo(sight, dir0)) ?? unit(perpTo([1, 0, 0], dir0))!;
  const flat = cross(dir0, tip); // leaning about it tips the bat toward or away from the camera
  const hintDir = seen.bat.dir;
  const chest = mid(seen.shoulders.front, seen.shoulders.back);
  const spine = unit(sub(chest, seen.hips)) ?? ([0, 1, 0] as V3);
  const tall = distance(chest, seen.hips);
  const wide = unit(perpTo(sub(seen.shoulders.front, seen.shoulders.back), spine)) ?? ([1, 0, 0] as V3);
  const out = cross(spine, wide);
  const at = (x: ArrayLike<number>): Hold => {
    const dir = unit(rotate(rotate(dir0, flat, x[3]! / DEG), tip, x[4]! / DEG))!;
    const face = rotate(batFrame(dir, carry(was.face, dir0, dir)).face, dir, x[5]! / DEG);
    const handle = add(was.handle, [x[0]! * CM, x[1]! * CM, x[2]! * CM]);
    const round = { front: was.round.front + x[6]!, back: was.round.back + x[9]! };
    const lie = { front: was.lie.front + x[7]!, back: was.lie.back + x[10]! };
    const pole = both((s) => {
      const wrist = wristOf(gripPoint(handle, dir, s), handOn(dir, face, s, round[s], lie[s]));
      const axis = unit(sub(wrist, seen.shoulders[s])) ?? dir;
      return rotate(unit(perpTo(was.pole[s], axis)) ?? unit(perpTo([0, -1, 0], axis)) ?? out, axis, x[s === "front" ? 8 : 11]! / DEG);
    });
    return { handle, dir, face, round, lie, pole };
  };
  /** Where the lines about each hand begin and end among the errors: neither hand's own three numbers touch the other's. */
  const own: Both<[number, number]> = { front: [0, 0], back: [0, 0] };
  const errors = (x: ArrayLike<number>): number[] => {
    const h = at(x);
    const held = reachFor(h, seen.shoulders, seen.bones);
    const e: number[] = [];
    /** Off where it was seen: across the picture, and along the line of sight, where one camera only guesses. */
    const off = (v: V3, sigma: number, sure = 1) => {
      const k = sure / sigma;
      if (!trust.sight) return e.push(v[0] * k, v[1] * k, v[2] * k);
      const along = dot(v, trust.sight);
      const rest = sub(v, mul(trust.sight, along));
      return e.push(rest[0] * k, rest[1] * k, rest[2] * k, (along * k) / trust.deep);
    };
    off(sub(h.handle, seen.bat.handle), trust.handle * CM);
    off(mul(sub(h.dir, hintDir), DEG), trust.lean);
    if (seen.bat.face) {
      const f = batFrame(h.dir, seen.bat.face).face;
      e.push((Math.atan2(dot(cross(f, h.face), h.dir), dot(f, h.face)) * DEG) / trust.face);
    } else {
      // Nobody saw which way it looks: a straight bat, as near as these arms can hold one.
      const f = restFace(h.dir);
      e.push((Math.atan2(dot(cross(f, h.face), h.dir), dot(f, h.face)) * DEG) / trust.straight);
    }
    for (const s of SIDES) {
      own[s][0] = e.length;
      const a = held.arms[s];
      const can = ABLE[s];
      const rest = RESTS[s];
      const w = armStands(s, { shoulder: seen.shoulders[s], elbow: a.elbow, wrist: a.wrist }, a.hand);
      const bend = Math.acos(Math.min(1, Math.max(-1, dot(unit(sub(seen.shoulders[s], a.elbow))!, unit(sub(a.wrist, a.elbow))!)))) * DEG;
      e.push(
        (h.round[s] - rest.round) / 14, past(h.round[s], can.round) / 3,
        (h.lie[s] - rest.lie) / 12, past(h.lie[s], can.lie) / 2,
        (w.back - rest.back) / 60, past(w.back, within(can.back)) / 3,
        (w.side - rest.side) / 40, past(w.side, within(can.side)) / 3,
        w.turn / 110, past(w.turn, within(can.turn)) / 5,
        past(bend, within(ELBOW)) / 4, len(held.short[s]) / 0.002,
      );
      off(sub(a.elbow, seen.elbows[s]), trust.arms * CM, seen.sure?.elbows[s]);
      off(sub(a.wrist, seen.wrists[s]), (trust.wrists ?? trust.arms) * CM, seen.sure?.wrists[s]);
      // The arm goes round the chest, not through it.
      for (const p of [a.elbow, mid(a.elbow, a.wrist), a.wrist]) {
        const v = sub(p, seen.hips);
        const up = dot(v, spine) / tall;
        const inside = 1 - Math.hypot(dot(v, wide) / CHEST.wide, dot(v, out) / CHEST.deep);
        e.push(up > 0 && up < 1 ? (Math.max(0, inside) * Math.min(1, up / 0.15, (1 - up) / 0.15)) / 0.12 : 0);
      }
      own[s][1] = e.length;
    }
    // Being followed, it stays near where it was a moment ago.
    if (steady > 0) for (let k = 0; k < N; k++) e.push((x[k]! * steady) / (k < 3 ? 3 : 14));
    return e;
  };
  return { at, errors, own };
}

/** Damped least squares from where it is: a few steps, always the same ones. */
function settle(p: ReturnType<typeof problem>, x0: readonly number[], steps: number): { x: number[]; cost: number } {
  const sum = (e: number[]) => e.reduce((t, y) => t + y * y, 0);
  let x = [...x0];
  let e = p.errors(x);
  let cost = sum(e);
  let damp = 0.01;
  for (let i = 0; i < steps; i++) {
    const J: number[][] = [];
    for (let k = 0; k < N - HANDS; k++) {
      const y = [...x];
      y[k]! += NUDGE;
      // Both hands are tried at once: each one's lines are its own.
      const two = k >= N - 2 * HANDS;
      if (two) y[k + HANDS]! += NUDGE;
      const f = p.errors(y);
      const by = f.map((v, m) => (v - e[m]!) / NUDGE);
      if (!two) J[k] = by;
      else for (const [s, col] of [["front", k], ["back", k + HANDS]] as const) J[col] = by.map((v, m) => ((m >= p.own[s][0] && m < p.own[s][1]) || m === p.own.back[1] + col ? v : 0));
    }
    const A = J.map((a) => J.map((b) => a.reduce((t, v, m) => t + v * b[m]!, 0)));
    const g = J.map((a) => a.reduce((t, v, m) => t + v * e[m]!, 0));
    let gain = -1;
    while (gain < 0 && damp < 1e6) {
      const step = solve(A.map((row, r) => row.map((v, k) => (r === k ? v * (1 + damp) + 1e-9 : v))), g);
      const y = x.map((v, k) => v - Math.max(-18, Math.min(18, step[k]!)));
      const f = p.errors(y);
      const c = sum(f);
      if (c < cost) {
        gain = cost - c;
        [x, e, cost] = [y, f, c];
        damp = Math.max(1e-5, damp / 6);
      } else damp *= 5;
    }
    if (gain < 1e-4 * (1 + cost)) break;
  }
  return { x, cost };
}

/** A small set of linear equations (Gauss, largest first). */
function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let k = 0; k < n; k++) {
    let p = k;
    for (let r = k + 1; r < n; r++) if (Math.abs(M[r]![k]!) > Math.abs(M[p]![k]!)) p = r;
    [M[k], M[p]] = [M[p]!, M[k]!];
    const d = M[k]![k]!;
    if (Math.abs(d) < 1e-15) continue;
    for (let r = 0; r < n; r++) {
      const f = r === k ? 0 : M[r]![k]! / d;
      if (f) for (let c = k; c <= n; c++) M[r]![c]! -= f * M[k]![c]!;
    }
  }
  return M.map((row, k) => (Math.abs(row[k]!) < 1e-15 ? 0 : row[n]! / row[k]!));
}

/** The whole directions a bat may have pointed in, from as much of one as was seen: with a camera's line of sight, toward it or away from it. */
function waysOf(seen: Seen, trust: Trust): V3[] {
  const r = len(seen.bat.dir);
  if (r < 1e-6) return [[0, -1, 0]];
  if (!trust.sight || r > 0.98) return [unit(seen.bat.dir)!];
  const rest = mul(trust.sight, Math.sqrt(1 - r * r));
  return [add(seen.bat.dir, rest), sub(seen.bat.dir, rest)];
}

/** Where a hold starts from when nothing came before it: the hands at rest on the handle, the face turned `turned` from the bat's own, the elbows as seen. */
function fresh(seen: Seen, dir: V3, turned = 0): Hold {
  return {
    handle: seen.bat.handle, dir,
    face: rotate(batFrame(dir, seen.bat.face ?? null).face, dir, turned / DEG),
    round: { front: RESTS.front.round, back: RESTS.back.round },
    lie: { front: RESTS.front.lie, back: RESTS.back.lie },
    pole: both((s) => sub(seen.elbows[s], seen.shoulders[s])),
  };
}
const ZERO = Array.from({ length: N }, () => 0);

/** Steps every way of taking a bat up is given before the most promising are carried on with, and how many those are. */
const [LOOK, PROMISING] = [5, 4];
/** How much further from where the bat pointed a moment ago the other way it may point can be, and still be looked at (degrees). */
const CHANGES = 40;
/** How firmly one moment of a movement stays by the one before it. */
const FOLLOWS = 0.35;
/** The hold for one moment: from `was` when it follows on from one, else the best of the ways a batter could take it up. */
export function holdBat(seen: Seen, trust: Trust, was: Hold | null = null): { hold: Hold; cost: number } {
  type Try = { p: ReturnType<typeof problem>; x: number[]; cost: number };
  const from = (p: Try["p"], x: readonly number[], steps: number): Try => ({ p, ...settle(p, x, steps) });
  // Following on, a bat that points well toward the camera or well away from it goes on doing so: only where the two look nearly alike could it have changed over.
  const turn = (d: V3) => (was ? angleDeg(was.dir, d) : 0);
  const all = waysOf(seen, trust);
  const least = Math.min(...all.map(turn));
  const ways = all.filter((d) => turn(d) <= least + CHANGES);
  const tries = was
    ? ways.map((dir) => from(problem(seen, trust, { ...was, handle: seen.bat.handle, dir, face: carry(was.face, was.dir, dir) }, trust.steady ?? FOLLOWS), ZERO, 12))
    : ways.flatMap((dir) => (seen.bat.face ? [0] : [0, 45, -45, 90, -90, 180]).flatMap((turned) =>
        ([[0, 0], [60, 0], [-60, 0], [0, 60], [0, -60]] as const).map(([f, b]) => from(problem(seen, trust, fresh(seen, dir, turned), 0), ZERO.map((_, k) => (k === 8 ? f : k === 11 ? b : 0)), LOOK)),
      )).sort((a, b) => a.cost - b.cost).slice(0, PROMISING).map((t) => from(t.p, t.x, 25 - LOOK));
  const best = tries.reduce((a, b) => (b.cost < a.cost ? b : a));
  return { hold: best.p.at(best.x), cost: best.cost };
}

/** A hold part of the way from one to another. */
export function between(a: Hold, b: Hold, t: number): Hold {
  const dir = unit(lerp(a.dir, b.dir, t)) ?? a.dir;
  const way = (p: V3, q: V3) => unit(lerp(unit(p) ?? p, unit(q) ?? q, t)) ?? p;
  return {
    handle: lerp(a.handle, b.handle, t), dir,
    face: batFrame(dir, way(carry(a.face, a.dir, dir), carry(b.face, b.dir, dir))).face,
    round: both((s) => a.round[s] + (b.round[s] - a.round[s]) * t),
    lie: both((s) => a.lie[s] + (b.lie[s] - a.lie[s]) * t),
    pole: both((s) => way(a.pole[s], b.pole[s])),
  };
}

/** How long the hands' own movement on the handle is evened over, seconds (one standard deviation). */
const EVEN = 0.035;

/**
 * The hold through a whole movement: settled where the bat hangs most nearly down (there a defence shows the ball its
 * face) and followed both ways from there, or from its first moment where that lies nearer to what was seen, and evened out in time so nothing trembles or jumps.
 */
export function holdThrough(moments: readonly Seen[], times: readonly number[], trust: Trust): Hold[] {
  const n = moments.length;
  if (!n) return [];
  let down = 0;
  moments.forEach((m, i) => {
    if (m.bat.dir[1] < moments[down]!.bat.dir[1] - 1e-6) down = i;
  });
  /** The whole movement followed from one moment, and how far it is from what was seen. */
  const followed = (start: number) => {
    const holds = new Array<Hold>(n);
    let cost = 0;
    const take = (i: number, was: Hold | null) => {
      const r = holdBat(moments[i]!, trust, was);
      holds[i] = r.hold;
      cost += r.cost;
    };
    take(start, null);
    for (let i = start + 1; i < n; i++) take(i, holds[i - 1]!);
    for (let i = start - 1; i >= 0; i--) take(i, holds[i + 1]!);
    return { holds, cost };
  };
  // An arm taken up the wrong way round at one moment stays so all through: followed from the start too, the nearer kept.
  const ways = [...new Set([down, 0])].map(followed);
  const { holds } = ways.reduce((a, b) => (b.cost < a.cost ? b : a));
  if (n < 3) return holds;
  return holds.map((h, i) => {
    let by = 0;
    let [handle, lean]: [V3, V3] = [[0, 0, 0], [0, 0, 0]];
    let face: V3 = [0, 0, 0];
    const [round, lie] = [{ front: 0, back: 0 }, { front: 0, back: 0 }];
    const pole: Both<V3> = { front: [0, 0, 0], back: [0, 0, 0] };
    for (let k = 0; k < n; k++) {
      const dt = times[k]! - times[i]!;
      if (Math.abs(dt) > 3 * EVEN) continue;
      const w = Math.exp(-0.5 * (dt / EVEN) ** 2);
      const g = holds[k]!;
      by += w;
      // How far the bat was moved from where it was seen is evened; where it was seen is not touched.
      handle = add(handle, mul(sub(g.handle, moments[k]!.bat.handle), w));
      lean = add(lean, mul(sub(g.dir, moments[k]!.bat.dir), w));
      face = add(face, mul(carry(g.face, g.dir, h.dir), w));
      for (const s of SIDES) {
        round[s] += g.round[s] * w;
        lie[s] += g.lie[s] * w;
        const axis = unit(sub(h.handle, moments[i]!.shoulders[s])) ?? h.dir;
        pole[s] = add(pole[s], mul(unit(perpTo(g.pole[s], axis)) ?? g.pole[s], w));
      }
    }
    const dir = unit(add(moments[i]!.bat.dir, mul(lean, 1 / by))) ?? h.dir;
    return {
      handle: add(moments[i]!.bat.handle, mul(handle, 1 / by)), dir,
      face: batFrame(dir, len(face) > 1e-6 ? carry(face, h.dir, dir) : h.face).face,
      round: both((s) => round[s] / by),
      lie: both((s) => lie[s] / by),
      pole: both((s) => (len(pole[s]) > 1e-6 ? pole[s] : h.pole[s])),
    };
  });
}

// ---------- On a whole pose ----------

/** What a pose has of a hold: its own arms and bat, as they are. Null without a bat. */
export function seenIn(p: Pose, bones: Bones = bonesOf(p), sure?: Seen["sure"]): Seen | null {
  const dir = p.bat_handle && p.bat_toe ? unit(sub(p.bat_toe, p.bat_handle)) : null;
  if (!p.bat_handle || !dir) return null;
  return {
    shoulders: { front: p.front_shoulder, back: p.back_shoulder }, hips: mid(p.front_hip, p.back_hip),
    elbows: { front: p.front_elbow, back: p.back_elbow }, wrists: { front: p.front_wrist, back: p.back_wrist },
    bones, sure, bat: { handle: p.bat_handle, dir, face: p.bat_face ?? null },
  };
}
export const bonesOf = (p: Pose): Bones =>
  both((s) => [distance(p[`${s}_shoulder`], p[`${s}_elbow`]), distance(p[`${s}_elbow`], p[`${s}_wrist`])] as const);

/** The hold a pose is already in, for one that follows on from it. */
export function holdOf(p: Pose): Hold | null {
  const seen = seenIn(p);
  if (!seen) return null;
  const { dir } = seen.bat;
  const face = batFrame(dir, seen.bat.face ?? null).face;
  const off = cross(dir, face);
  const hands = both((s) => handAt({ wrist: seen.wrists[s], grip: gripPoint(seen.bat.handle, dir, s), dir, side: s }));
  return {
    handle: seen.bat.handle, dir, face,
    round: both((s) => {
      const flat = s === "front" ? mul(hands[s].palm, -1) : hands[s].palm;
      return Math.atan2(dot(flat, off), dot(flat, face)) * DEG;
    }),
    lie: both((s) => Math.asin(Math.min(1, Math.max(-1, dot(hands[s].along, dir)))) * DEG),
    pole: both((s) => sub(seen.elbows[s], seen.shoulders[s])),
  };
}

/** The pose with its arms and its bat in this hold, its bones the length they are; everything else as it was. */
export function inHold(p: Pose, h: Hold, bones: Bones): Pose {
  const { hold, arms } = withinReach(h, { front: p.front_shoulder, back: p.back_shoulder }, bones);
  return {
    ...p, front_elbow: arms.front.elbow, front_wrist: arms.front.wrist, back_elbow: arms.back.elbow, back_wrist: arms.back.wrist,
    bat_handle: hold.handle, bat_toe: add(hold.handle, mul(hold.dir, BAT.handsToToe)), bat_face: hold.face,
  };
}

/** The pose with one hand alone on its bat, the other arm as it was: the hand as it rests on a handle, the elbow the way it bends. */
export function oneHand(p: Pose, side: GripSide, bones: readonly [number, number]): Pose {
  const seen = seenIn(p);
  if (!seen) return p;
  const { dir } = seen.bat;
  const face = batFrame(dir, seen.bat.face ?? null).face;
  const wrist = wristOf(gripPoint(seen.bat.handle, dir, side), handOn(dir, face, side, RESTS[side].round, RESTS[side].lie));
  const r = twoBone(p[`${side}_shoulder`], bones[0], bones[1], wrist, sub(p[`${side}_elbow`], p[`${side}_shoulder`]));
  const by = sub(r.end, wrist); // a bat held out of reach comes to the hand
  return { ...p, [`${side}_elbow`]: r.mid, [`${side}_wrist`]: r.end, bat_handle: add(p.bat_handle!, by), bat_toe: add(p.bat_toe!, by) };
}

/** How far past what an arm can do either arm of a pose is, degrees (0: a person could hold the bat so). */
export function poseStrain(p: Pose): Both<number> | null {
  const dir = p.bat_handle && p.bat_toe ? unit(sub(p.bat_toe, p.bat_handle)) : null;
  if (!dir) return null;
  return both((s) => strain(s, { shoulder: p[`${s}_shoulder`], elbow: p[`${s}_elbow`], wrist: p[`${s}_wrist`] }, gripPoint(p.bat_handle!, dir, s), dir));
}
