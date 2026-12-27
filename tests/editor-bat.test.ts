import { describe, expect, it } from "vitest";
import { HAND_SIZE, poseStrain } from "@/engine/hold";
import { ARM_GIVE, MOMENTS, dragHandle, heldNaturally, placeBat, type Handle, type Pose, type V3 } from "@/engine/pose-model";
import { add, angleDeg, cross, distance, dot, gripPoint, mul, rotate, sub, unit } from "@/engine/rig";
import { starterPose, withStarterBat } from "@/lib/pose-starters";

// The shot-model editor's bat (2026-11-20): its toe dragged right round in each view, and each hand dragged out past
// the arm's reach, a step at a time as a finger drags. Held to: every bone one length, both hands on their grips,
// wrists and forearms never turned further than an arm turns (2026-12-22), and the blade never through a leg (an
// edit that would do any of these is refused: the last pose the batter can hold stays). Within 30 degrees of where the
// drag began no elbow jumps or flips over; a bat taken much further round has to be held another way, and there the
// arms may change over.

const SHOTS = ["front_foot_defence", "back_foot_defence"] as const;
const PLANES: Record<string, (r: number) => V3> = {
  side: (r) => [Math.sin(r), -Math.cos(r), 0],
  front: (r) => [0, -Math.cos(r), Math.sin(r)],
  "3D": (r) => unit([Math.sin(r) * 0.7, -Math.cos(r), Math.sin(r) * 0.7 * Math.cos(r * 2)])!,
};

const AXES: Record<string, V3> = { side: [0, 0, 1], front: [1, 0, 0], "3D": [Math.SQRT1_2, 0, Math.SQRT1_2] };

function check(p: Pose, lengths: number[], prev: Record<string, V3 | null>, last: Pose | null = null, near = true): { flips: number } {
  const L = (["front", "back"] as const).flatMap((s) => [distance(p[`${s}_shoulder`], p[`${s}_elbow`]), distance(p[`${s}_elbow`], p[`${s}_wrist`])]);
  L.forEach((l, i) => expect(l).toBeCloseTo(lengths[i]!, 9));
  const dir = unit(sub(p.bat_toe!, p.bat_handle!))!;
  let flips = 0;
  for (const s of ["front", "back"] as const) {
    if (last && near) for (const k of ["elbow", "wrist"] as const) expect(distance(p[`${s}_${k}`], last[`${s}_${k}`]), `${s} ${k} jumped`).toBeLessThan(0.06);
    const g = gripPoint(p.bat_handle!, dir, s);
    expect(distance(p[`${s}_wrist`], g)).toBeCloseTo(HAND_SIZE, 6);
    expect(poseStrain(p)![s]).toBeLessThanOrEqual(ARM_GIVE);
    const bend = angleDeg(sub(p[`${s}_elbow`], p[`${s}_shoulder`]), sub(p[`${s}_wrist`], p[`${s}_elbow`]));
    const n = bend > 15 && bend < 165 ? unit(cross(sub(p[`${s}_wrist`], p[`${s}_shoulder`]), sub(p[`${s}_elbow`], p[`${s}_shoulder`]))) : null;
    if (n && prev[s] && near && dot(n, prev[s]!) < 0) flips++;
    prev[s] = n;
  }
  expect(heldNaturally(p)).toBe(true);
  return { flips };
}
const lengthsOf = (p: Pose) => (["front", "back"] as const).flatMap((s) => [distance(p[`${s}_shoulder`], p[`${s}_elbow`]), distance(p[`${s}_elbow`], p[`${s}_wrist`])]);

describe("the editor's bat", () => {
  for (const shot of SHOTS)
    for (const m of MOMENTS)
      for (const [plane, at] of Object.entries(PLANES))
        it(`${shot}, ${m.id}: the toe dragged right round from ${plane} keeps the hands on the bat as a batter's are`, () => {
          let p = withStarterBat(starterPose(shot, m.id), shot, m.id);
          expect(heldNaturally(p)).toBe(true);
          const began = p; // as the page drags: from where the finger went down, following on from what it shows
          const lengths = lengthsOf(p);
          const prev: Record<string, V3 | null> = { front: null, back: null };
          let flips = 0;
          for (let a = 0; a <= 360; a += 3) {
            const last = p;
            p = dragHandle(began, "bat_toe", add(began.bat_handle!, mul(at((a * Math.PI) / 180), 0.43)), last);
            check(p, lengths, prev, last, false);
          }
          for (const way of [1, -1]) {
            p = began;
            for (const s of ["front", "back"]) prev[s] = null;
            for (let a = 2; a <= 30; a += 2) {
              const last = p;
              p = dragHandle(began, "bat_toe", add(began.bat_handle!, rotate(sub(began.bat_toe!, began.bat_handle!), AXES[plane]!, (a * way * Math.PI) / 180)), last);
              flips += check(p, lengths, prev, last).flips;
            }
          }
          expect(flips).toBe(0);
        });

  for (const shot of SHOTS)
    for (const hand of ["front_wrist", "back_wrist"] as const)
      it(`${shot}: the ${hand === "front_wrist" ? "top" : "bottom"} hand dragged out past the arm's reach stops at its reach, every way`, () => {
        for (const way of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as V3[]) {
          let p = withStarterBat(starterPose(shot, "contact"), shot, "contact");
          const lengths = lengthsOf(p);
          const prev: Record<string, V3 | null> = { front: null, back: null };
          const began = p;
          const start = p[hand];
          let flips = 0;
          for (let k = 1; k <= 40; k++) {
            p = dragHandle(began, hand as Handle, add(start, mul(way, 0.02 * k)), p);
            flips += check(p, lengths, prev).flips;
          }
          expect(flips).toBe(0);
          // 80 cm asked for; the arm reaches less, and the hand stays where the arm can hold it.
          expect(distance(start, p[hand])).toBeLessThan(0.8);
        }
      });

  it("a pose already outside a batter's hold (an old saved model) can still be moved back", () => {
    let p = placeBat(starterPose("front_foot_defence", "contact"), [0, -1, 0]);
    // Put the blade through the front shin, as no edit now can.
    const shin = mul(add(p.front_knee, p.front_ankle), 0.5);
    p = { ...p, bat_toe: add(shin, [0, -0.05, 0]), bat_handle: add(shin, [0, 0.38, 0]) };
    expect(heldNaturally(p)).toBe(false);
    const moved = dragHandle(p, "bat_toe", add(p.bat_handle!, [0.3, -0.3, 0.1]));
    expect(moved).not.toBe(p);
  });
});
