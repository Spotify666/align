// The one body every batter is drawn with. Points on a person come from a tracker, which marks a shoulder on top of
// the arm and a wrist past the hand's crease, and from one camera reads a limb long or short as it turns; bones
// drawn between them are longer than a person's, or change length as they move. So a shot is never drawn on
// its points: the drawn batter, whose bones are always their own length, takes it up, standing on the same
// spots, every joint bent as it was, the bat in both hands (public/art/batter; scripts/batter).
//
// Drawing only: the analysis never reads this. Pure. Units: body heights.

import { holdOf, inHold, type Bones } from "@/engine/hold";
import { chestOf, pelvisOf, type Pose } from "@/engine/pose-model";
import { FOOT, add, distance, footAt, footWay, len, mid, mul, sub, twoBone, unit, type FootShape, type V3 } from "@/engine/rig";
import { J, SIDES, kneeInPicture, type Side } from "./motion/feet";

/** The drawn body's own bones (the grown player's, from its file), its arms and back a little longer, as a batter's are. */
export const BUILD = {
  hips: 0.1135,
  trunk: 0.27,
  shoulders: 0.23,
  neck: 0.1417,
  upper: 0.154,
  fore: 0.158,
  thigh: 0.2421,
  shin: 0.2496,
  foot: { sole: 0.1269, ankle: [0.028, 0.0507], heelMark: 0 } satisfies FootShape,
} as const;
export const ARMS: Bones = { front: [BUILD.upper, BUILD.fore], back: [BUILD.upper, BUILD.fore] };
const LEG = BUILD.thigh + BUILD.shin;
const ARM = BUILD.upper + BUILD.fore;

/** The four limbs' own bones, as the points have them: shoulder to elbow, elbow to wrist, hip to knee, knee to ankle. */
export type Limbs = Record<Side, readonly [upper: number, fore: number, thigh: number, shin: number]>;
export const limbsOf = (p: Pose): Limbs => {
  const of = (s: Side) => (["shoulder elbow", "elbow wrist", "hip knee", "knee ankle"] as const).map((x) => distance(...(x.split(" ").map((part) => p[J(s, part)]) as [V3, V3]))) as unknown as Limbs[Side];
  return { front: of("front"), back: of("back") };
};

export interface Built {
  pose: Pose;
  /** Where a thing near the hands (the bat, the ball it meets) goes with them. */
  held: (p: V3) => V3;
}
/**
 * The drawn batter in this pose. `sight`: toward the camera, where depth was one camera's guess, so that a knee goes where
 * the picture shows it. `limbs`: how long the pose's own bones are, where that is known better than from this one
 * moment. The bat, when the pose has one, stays where it is among the hands and both hands close on it.
 */
export function built(p: Pose, { sight = null, limbs = limbsOf(p) }: { sight?: V3 | null; limbs?: Limbs } = {}): Built {
  const q = { ...p };

  // The feet stand where they stood.
  for (const s of SIDES) {
    const seen = { ankle: p[J(s, "ankle")], heel: p[J(s, "heel")], toe: p[J(s, "foot")] };
    const sole = distance(seen.heel, seen.toe);
    const way = footWay(seen, { sole, ankle: [FOOT.ankle[0] * sole, FOOT.ankle[1] * sole], heelMark: 0 }, null);
    const foot = footAt(seen, BUILD.foot, way);
    const under = Math.min(foot.heel[1], foot.toe[1]) - Math.max(0, Math.min(seen.heel[1], seen.toe[1]));
    for (const [part, at] of [["ankle", foot.ankle], ["heel", foot.heel], ["foot", foot.toe]] as const) q[J(s, part)] = sub(at, [0, under, 0]);
  }

  // The hips over them, each leg as straight or as bent as it was, and no longer than it is.
  const over = SIDES.map((s) => add(q[J(s, "ankle")], mul(sub(p[J(s, "hip")], p[J(s, "ankle")]), LEG / (limbs[s][2] + limbs[s][3]))));
  const line = unit(sub(p.front_hip, p.back_hip)) ?? ([1, 0, 0] as V3);
  const hipOf = (middle: V3, s: Side) => add(middle, mul(line, ((s === "front" ? 1 : -1) * BUILD.hips) / 2));
  let pelvis = mid(over[0]!, over[1]!);
  for (let i = 0; i < 12; i++) {
    const short = SIDES.flatMap((s) => {
      const down = sub(q[J(s, "ankle")], hipOf(pelvis, s));
      const need = len(down) - LEG * 0.998;
      return need > 0 ? [mul(unit(down)!, need)] : [];
    });
    if (!short.length) break;
    pelvis = add(pelvis, mul(short.reduce((a, b) => add(a, b)), 1 / short.length));
  }
  for (const s of SIDES) {
    const [hip, ankle] = [hipOf(pelvis, s), q[J(s, "ankle")]];
    const [thigh, shin] = [sub(p[J(s, "knee")], p[J(s, "hip")]), sub(p[J(s, "knee")], p[J(s, "ankle")])];
    const knee = mid(add(hip, mul(thigh, BUILD.thigh / limbs[s][2])), add(ankle, mul(shin, BUILD.shin / limbs[s][3])));
    const bends = sight ? kneeInPicture(hip, BUILD.thigh, BUILD.shin, ankle, knee, sub(q[J(s, "foot")], q[J(s, "heel")]), sight) : thigh;
    const leg = twoBone(hip, BUILD.thigh, BUILD.shin, ankle, bends);
    q[J(s, "hip")] = hip;
    q[J(s, "knee")] = leg.mid;
  }

  // The back, the shoulders and the head, each leaning as it leaned.
  const [low, high] = [pelvisOf(p), chestOf(p)];
  const chest = add(pelvis, mul(unit(sub(high, low)) ?? [0, 1, 0], BUILD.trunk));
  const across = unit(sub(p.front_shoulder, p.back_shoulder)) ?? line;
  q.front_shoulder = add(chest, mul(across, BUILD.shoulders / 2));
  q.back_shoulder = sub(chest, mul(across, BUILD.shoulders / 2));
  q.head = add(chest, mul(unit(sub(p.head, high)) ?? [0, 1, 0], BUILD.neck));

  // The hands as far from the shoulders as these arms put them, the elbows bent as they were.
  const out = (2 * ARM) / (limbs.front[0] + limbs.front[1] + limbs.back[0] + limbs.back[1]);
  const held = (v: V3) => add(chest, mul(sub(v, high), out));
  const hold = holdOf(p);
  if (hold) return { pose: inHold(q, { ...hold, handle: held(hold.handle) }, ARMS), held };
  for (const s of SIDES) {
    // Never quite straight, where a tracker's tremble would throw the elbow about.
    const [shoulder, out] = [q[J(s, "shoulder")], sub(held(p[J(s, "wrist")]), q[J(s, "shoulder")])];
    const wrist = add(shoulder, mul(out, Math.min(1, (0.994 * ARM) / (len(out) || 1))));
    const arm = twoBone(shoulder, BUILD.upper, BUILD.fore, wrist, sub(p[J(s, "elbow")], p[J(s, "shoulder")]));
    q[J(s, "elbow")] = arm.mid;
    q[J(s, "wrist")] = arm.end;
  }
  return { pose: q, held };
}
