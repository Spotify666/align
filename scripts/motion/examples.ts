// Makes the shots Aline shows as examples ("Try this", the sample reports): a real batter's own movement,
// the owner's, with only what coaching or a check asks for put right. Written to src/engine/fixtures/examples.json by
//   node scripts/motion/examples.mjs
//
// Until 2026-12-26 they were scripted by numbers, and it showed: knees that bent down the pitch, a chin in the
// air, shoulders wider than any batter's, hands where no arm reaches. Nobody moves like that. Now:
// - the front-foot defence is the owner's filmed one (scripts/motion/filmed): the front foot down
//   sooner and a little further, everything still by the time the ball arrives, the bat straight;
// - the back-foot defence starts from the same stance and pick-up, the feet, hips and hands going where the shot is
//   coached and the owner's back-foot clip has them;
// - the drive is the front-foot defence with the hands going on through the ball and the shoulders opening after it.
// What is authored is where the feet, the hips and the hands go and when; every bone is the owner's own length, every knee
// and foot turns as theirs did, and both hands hold the bat by the one hold every figure is given (src/engine/hold.ts).

import { readFileSync } from "node:fs";
import { holdThrough, inHold, type Seen, type Trust } from "@/engine/hold";
import type { Pose } from "@/engine/pose-model";
import { add, distance, lerp, mid, mul, perpTo, rotate, sub, twoBone, unit, type V3 } from "@/engine/rig";
import { fitTake, poseAt, type Fitted } from "@/lib/motion/fit";
import type { Shot, Take } from "@/lib/motion/types";

/** Moments a second the movement is worked out at. */
const FPS = 80;
/** Seconds from the start to the ball, and to the end. */
const [BALL, SECONDS] = [0.95, 2];
type Key<T> = ReadonlyArray<readonly [t: number, v: T]>;
const SIDES = ["front", "back"] as const;
type Both<T> = Record<(typeof SIDES)[number], T>;
const both = <T>(f: (s: (typeof SIDES)[number]) => T): Both<T> => ({ front: f("front"), back: f("back") });
const root = new URL("../../", import.meta.url).pathname;
const read = (p: string) => JSON.parse(readFileSync(`${root}${p}`, "utf8"));
/** Centimetres on a batter of 1.75 m, in body heights: how the movements below are written. */
const cm = (f: number, u: number, a: number): V3 => [f / 175, u / 175, a / 175];

// ---------- Between keys

/** Eases into and out of every key and never goes past one (Fritsch and Butland), as a person's movement does. */
function through(keys: Key<number>, t: number): number {
  const n = keys.length;
  if (t <= keys[0]![0]) return keys[0]![1];
  if (t >= keys[n - 1]![0]) return keys[n - 1]![1];
  let i = 0;
  while (keys[i + 1]![0] < t) i++;
  const h = (k: number) => keys[k + 1]![0] - keys[k]![0];
  const d = (k: number) => (keys[k + 1]![1] - keys[k]![1]) / h(k);
  const m = (k: number) => {
    if (k <= 0 || k >= n - 1) return 0;
    const [a, b] = [d(k - 1), d(k)];
    if (a * b <= 0) return 0;
    const [u, v] = [2 * h(k) + h(k - 1), h(k) + 2 * h(k - 1)];
    return (u + v) / (u / a + v / b);
  };
  const s = (t - keys[i]![0]) / h(i);
  const [s2, s3] = [s * s, s ** 3];
  return (2 * s3 - 3 * s2 + 1) * keys[i]![1] + (s3 - 2 * s2 + s) * h(i) * m(i) + (3 * s2 - 2 * s3) * keys[i + 1]![1] + (s3 - s2) * h(i) * m(i + 1);
}
const throughV = (keys: Key<V3>, t: number): V3 => [0, 1, 2].map((k) => through(keys.map(([a, v]) => [a, v[k]!] as const), t)) as unknown as V3;
/** 0 until `from`, 1 from `to`. */
const ramp = (t: number, from: number, to: number) => through([[from, 0], [to, 1]], t);

// ---------- The real batter

export const real: Fitted = fitTake(read("scripts/motion/filmed/take.json") as Take, read("scripts/motion/filmed/shot.json") as Shot);
const L = real.lengths;
const filmed = (t: number): Pose => poseAt(real, t).pose;
/** Seconds of the owner's clip: still in the stance, the front foot setting off, the bat's top, the foot down, the ball, and leaning right into it. */
const CLIP = { still: 0.87, off: 1.33, top: 1.5349, down: 1.8352, ball: 1.9019, into: 2.02 } as const;

/** A body without its arms, in terms that can be moved: where it stands and which way each part goes. */
interface Body {
  hips: V3;
  /** From the back hip to the front one, up the trunk, and from the back shoulder to the front one (directions). */
  wide: V3;
  trunk: V3;
  shoulders: V3;
  /** The nose from between the shoulders. */
  head: V3;
  /** Each ankle, its heel and toes from it, and the way the knee bends off the line from the hip. */
  ankle: Both<V3>;
  heel: Both<V3>;
  toe: Both<V3>;
  knee: Both<V3>;
}
function bodyOf(p: Pose): Body {
  const [hips, chest] = [mid(p.front_hip, p.back_hip), mid(p.front_shoulder, p.back_shoulder)];
  return {
    hips, wide: unit(sub(p.front_hip, p.back_hip))!, trunk: unit(sub(chest, hips))!, shoulders: unit(sub(p.front_shoulder, p.back_shoulder))!, head: sub(p.head, chest),
    ankle: both((s) => p[`${s}_ankle`]), heel: both((s) => sub(p[`${s}_heel`], p[`${s}_ankle`])), toe: both((s) => sub(p[`${s}_foot`], p[`${s}_ankle`])),
    knee: both((s) => unit(perpTo(sub(p[`${s}_knee`], p[`${s}_hip`]), unit(sub(p[`${s}_ankle`], p[`${s}_hip`]))!))!),
  };
}
const chestOf = (b: Body): V3 => add(b.hips, mul(unit(b.trunk)!, L.trunk));
/** The joints of a body on the owner's own bones (arms and bat still to come). */
function standing(b: Body): Pose {
  const chest = chestOf(b);
  const [w, sh] = [unit(b.wide)!, unit(b.shoulders)!];
  const out: Record<string, V3> = { head: add(chest, b.head) };
  for (const s of SIDES) {
    const way = s === "front" ? 0.5 : -0.5;
    const hip = add(b.hips, mul(w, L.hipWidth * way));
    const leg = twoBone(hip, L.thigh[s], L.shin[s], b.ankle[s], b.knee[s]);
    Object.assign(out, { [`${s}_shoulder`]: add(chest, mul(sh, L.shoulderWidth * way)), [`${s}_hip`]: hip, [`${s}_knee`]: leg.mid, [`${s}_ankle`]: leg.end, [`${s}_heel`]: add(leg.end, b.heel[s]), [`${s}_foot`]: add(leg.end, b.toe[s]) });
  }
  return out as unknown as Pose;
}

/** A foot turned on the ground, degrees toward the off side. */
const turnedOut = (v: V3, deg: number): V3 => rotate(v, [0, 1, 0], (-deg * Math.PI) / 180);
/**
 * Legs as a person's: each knee mostly over its own toes (one side-on camera can't see how far out a knee points), and
 * no leg locked straight: a back foot whose leg runs out of length is drawn up the pitch on its toe.
 */
function onLegs(b: Body, share = 0.6): Body {
  const w = unit(b.wide)!;
  const hip = both((s) => add(b.hips, mul(w, L.hipWidth * (s === "front" ? 0.5 : -0.5))));
  const ankle = both((s) => {
    let a = b.ankle[s];
    const long = (L.thigh[s] + L.shin[s]) * 0.988;
    for (let i = 0; i < 4 && distance(a, hip[s]) > long; i++) {
      const d = sub(hip[s], a);
      const flat = Math.hypot(d[0], d[2]);
      const k = (distance(a, hip[s]) - long) * (distance(a, hip[s]) / Math.max(0.05, flat ** 2));
      a = add(a, [d[0] * k, 0, d[2] * k]);
    }
    return a;
  });
  const knee = both((s) => {
    const axis = unit(sub(ankle[s], hip[s]))!;
    const toes = unit(perpTo(sub(b.toe[s], b.heel[s]), axis));
    return toes ? unit(perpTo(lerp(b.knee[s], toes, share), axis))! : b.knee[s];
  });
  return { ...b, ankle, knee };
}

/** Where the hands and the bat are wanted at a moment: the handle from between the shoulders, the bat's way, each elbow from its own shoulder. */
interface Hands {
  at: V3;
  dir: V3;
  elbows: Both<V3>;
  /** Each wrist from the handle as the clip has it, and how far the hands are still where they were filmed (0: placed here). */
  wrists?: { from: Both<V3>; as: number };
}
function handsOf(p: Pose): Hands {
  const chest = mid(p.front_shoulder, p.back_shoulder);
  return {
    at: sub(p.bat_handle!, chest), dir: unit(sub(p.bat_toe!, p.bat_handle!))!, elbows: both((s) => sub(p[`${s}_elbow`], p[`${s}_shoulder`])),
    wrists: { from: both((s) => sub(p[`${s}_wrist`], p.bat_handle!)), as: 1 },
  };
}
const blend = (a: Hands, b: Hands, k: number): Hands => ({
  at: lerp(a.at, b.at, k), dir: unit(lerp(a.dir, b.dir, k))!, elbows: both((s) => lerp(a.elbows[s], b.elbows[s], k)),
  wrists: a.wrists && { from: a.wrists.from, as: a.wrists.as * (1 - k) },
});

/** How closely the arms follow what is wanted of them: the bat closely, its face straight, the elbows as they come. */
const ASKED: Trust = { sight: null, deep: 1, handle: 1.5, lean: 3, face: 15, straight: 7, arms: 5, wrists: 2 };
const BONES = { front: [L.upper.front, L.fore.front], back: [L.upper.back, L.fore.back] } as const;

export interface Example {
  shot: string;
  /** When the bat meets the ball, seconds from the start. */
  contact: number;
  /** Seconds between poses. */
  every: number;
  poses: Pose[];
}
/** The whole movement: a body and its hands at every moment, held as a person can. */
function played(shot: string, contact: number, seconds: number, at: (t: number) => { body: Body; hands: Hands }): Example {
  const times = Array.from({ length: Math.round(seconds * FPS) + 1 }, (_, i) => i / FPS);
  const moments = times.map(at);
  const stood = moments.map((m) => standing(m.body));
  const wanted: Seen[] = moments.map(({ hands }, i) => {
    const p = stood[i]!;
    const chest = mid(p.front_shoulder, p.back_shoulder);
    const handle = add(chest, hands.at);
    const elbows = both((s) => add(p[`${s}_shoulder`], hands.elbows[s]));
    return { shoulders: both((s) => p[`${s}_shoulder`]), hips: mid(p.front_hip, p.back_hip), elbows, wrists: both((s) => (hands.wrists ? add(handle, hands.wrists.from[s]) : handle)), bones: BONES, sure: { elbows: both(() => 1), wrists: both(() => hands.wrists?.as ?? 0) }, bat: { handle, dir: hands.dir } };
  });
  return { shot, contact, every: 1 / FPS, poses: holdThrough(wanted, times, ASKED).map((h, i) => inHold(stood[i]!, h, BONES)) };
}

// ---------- The front-foot defence

// The numbers below were settled by trying them: against the app's own checks from the side and from the bowler's end,
// what an arm can do, and knees and elbows that keep a person's bend (tests/examples.test.ts holds them to it).

const between = (from: V3, to: V3, k: number) => unit(lerp(from, to, k))!;
/** The line of the shoulders, open to the bowler by `deg` from side-on. */
const openBy = (deg: number, up: number): V3 => [Math.cos((deg * Math.PI) / 180), up, -Math.sin((deg * Math.PI) / 180)];

/**
 * The front-foot body at a time: the owner's own stride, the front foot 14 cm further and across to the ball's line, so
 * bat and pad come together, the shoulders more side-on, everything still before the ball comes. How far across the
 * head and the chest are is what one side-on camera guesses: they are brought over the front foot.
 */
function strideTo(ball: number): (t: number) => Body {
  const start = bodyOf(filmed(CLIP.still));
  const spot = add(start.ankle.back, start.toe.back)[2];
  const clip: Key<number> = [[0, CLIP.still], [ball - 0.6, CLIP.off], [ball - 0.4, CLIP.top], [ball - 0.27, CLIP.down], [ball - 0.155, CLIP.into - 0.03], [ball + 0.06, CLIP.into]];
  return (t) => {
    const b = bodyOf(filmed(through(clip, t)));
    const k = ramp(t, ball - 0.52, ball - 0.16);
    const chest = add(chestOf(b), cm(-5 * k, 0, -17 * k));
    const hips = add(b.hips, cm(3.5 * k, 0, 0));
    // The back foot turns on its toe and stays on its spot; how far it seems to slide toward the camera is a guess too.
    const slid = add(b.ankle.back, b.toe.back)[2] - spot;
    return onLegs({
      ...b, hips, trunk: unit(sub(chest, hips))!, shoulders: between(b.shoulders, openBy(36, 0.12), k),
      ankle: { back: sub(b.ankle.back, [0, 0, slid]), front: add(b.ankle.front, cm(13.8 * k, 0, 12 * k)) },
    });
  };
}
/** The hands come down in their own time, after the body: the clip's, from when the bat is up. */
const downTo = (ball: number): Key<number> => [[0, CLIP.still], [ball - 0.61, CLIP.off], [ball - 0.4, CLIP.top], [ball - 0.09, 1.83], [ball, CLIP.ball], [ball + 0.1, CLIP.ball + 0.012]];

export function frontFoot(ball = BALL, seconds = SECONDS): Example {
  const [body, clip] = [strideTo(ball), downTo(ball)];
  const lean = (32 * Math.PI) / 180;
  return played("front_foot_defence", ball, seconds, (t) => {
    const own = handsOf(filmed(through(clip, t)));
    // Straight, and beside the front pad with no way through between them, by the time it meets the ball: how far across
    // the hands are and how a bat leans that way is what one side-on camera shows least.
    const met: Hands = { ...own, wrists: undefined, at: add(own.at, cm(-2.5, -4, -5.5)), dir: [-Math.sin(lean), -Math.cos(lean), 0.03] };
    return { body: body(t), hands: blend(own, met, ramp(t, ball - 0.32, ball - 0.03)) };
  });
}

// ---------- The back-foot defence

export function backFoot(ball = BALL, seconds = SECONDS): Example {
  const still = bodyOf(filmed(CLIP.still));
  // The feet a little further apart than for the front-foot shot, as in the owner's back-foot clip.
  const stance: Body = { ...still, hips: add(still.hips, cm(4, -0.5, 0)), ankle: { ...still.ankle, front: add(still.ankle.front, cm(8, 0, 0)) } };
  const clip = downTo(ball);
  const land = { back: ball - 0.3, front: ball - 0.14 };
  const lift = (t: number, from: number, to: number) => cm(0, through([[from, 0], [(from + to) / 2, 5], [to, 0]], t), 0);
  const met: Hands = { at: cm(31, -34.8, 15), dir: unit([-0.256, -1, -0.109])!, elbows: { front: cm(14, -21.8, 32.2), back: cm(8, -26, -8) } };
  return played("back_foot_defence", ball, seconds, (t) => {
    const back = ramp(t, ball - 0.56, land.back);
    const front = ramp(t, ball - 0.42, land.front);
    const up = ramp(t, ball - 0.5, ball - 0.12);
    const body = onLegs({
      hips: add(stance.hips, throughV([[ball - 0.6, cm(0, 0, 0)], [ball - 0.3, cm(-20, 4.5, 3)], [ball - 0.1, cm(-34.3, 7.4, 6.5)]], t)),
      wide: between(stance.wide, unit([17, 0.5, -13])!, up),
      trunk: between(stance.trunk, unit([8, 51, 8])!, up),
      shoulders: between(stance.shoulders, unit([31, 3, -24])!, up),
      head: lerp(stance.head, cm(17, 11, 9), up),
      ankle: {
        back: add(stance.ankle.back, add(mul(cm(-23, 0, 6), back), lift(t, ball - 0.56, land.back))),
        front: add(stance.ankle.front, add(mul(cm(-50, 0, 16), front), lift(t, ball - 0.42, land.front))),
      },
      heel: { back: stance.heel.back, front: turnedOut(stance.heel.front, 10 * front) },
      toe: { back: stance.toe.back, front: turnedOut(stance.toe.front, 10 * front) },
      knee: { back: between(stance.knee.back, unit([0.35, 0, 1])!, up), front: between(stance.knee.front, unit([0.75, 0, 0.8])!, up) },
    });
    const own = handsOf(filmed(through(clip, t)));
    const [k, w] = [ramp(t, ball - 0.35, ball - 0.02), ramp(t, ball - 0.376, ball - 0.02)];
    return { body, hands: { at: lerp(own.at, met.at, k), dir: between(own.dir, met.dir, w), elbows: both((s) => lerp(own.elbows[s], met.elbows[s], k)), wrists: own.wrists && { from: own.wrists.from, as: 1 - k } } };
  });
}

// ---------- The front-foot drive

export function drive(ball = BALL, seconds = SECONDS): Example {
  const [body, clip] = [strideTo(ball), downTo(ball)];
  const met: Hands = { at: cm(41.6, -11, 12.9), dir: unit([-0.1, -1, -0.12])!, elbows: { front: cm(22, -7, 21), back: cm(43, -4, 9) } };
  const end = { at: cm(49, 13, 32.9), dir: unit([0.51, 0.3, -0.65])!, elbows: { front: cm(11, -6, 10), back: cm(18, -4, 0) } };
  return played("drive", ball, seconds, (t) => {
    const down = blend(handsOf(filmed(through(clip, t))), met, ramp(t, ball - 0.3, ball + 0.1));
    const k = ramp(t, ball - 0.06, ball + 0.31);
    if (k === 0) return { body: body(t), hands: down };
    // The shoulders open up through the ball, so the bottom hand can go on after it.
    const on = body(t);
    const turned: Body = { ...on, shoulders: between(on.shoulders, openBy(66, 0.1), k) };
    // The bat swings on through the ball about the hands, from hanging down to out in front.
    const [a, z] = [Math.atan2(down.dir[0], -down.dir[1]), Math.atan2(end.dir[0], -end.dir[1])];
    const w = a + (z - a) * k;
    const dir = unit([Math.sin(w), -Math.cos(w), down.dir[2] + (end.dir[2] - down.dir[2]) * k])!;
    return { body: turned, hands: { at: lerp(down.at, end.at, k), dir, elbows: both((s) => lerp(down.elbows[s], end.elbows[s], k)) } };
  });
}
