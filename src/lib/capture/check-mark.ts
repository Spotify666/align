// Is a tap where the ball or the bat can be? A mark is taken as the truth by every measure that rests on it, so a slip of
// the finger, or the wrong picture, used to come back as a fact ("172% of your height behind"). These are limits of what a
// bat and a ball can do, not of how well a shot is played: a tap past them is asked for again, or can be skipped.

import { J, type ImgPoint } from "@/engine/types";
import type { Marks, TrackingResult } from "./build-observation";

/**
 * Shares of the batter's height, in the picture (where a distance only ever looks shorter than it is). The longest bat allowed is
 * 96.5 cm, held near its top: 0.55 of a grown batter, up to 0.65 of a child with a bat too big for them. The rest is
 * room for the tracker, which places a gloved hand to about 0.05.
 */
const BAT_REACH = 0.75;
const HANDS_REACH = 0.25;
const BAT_LEAST = 0.05;
/** How sure the tracker must be of a joint for a tap to be held to it. */
const SURE = 0.5;

type At = readonly [number, number];
type Tracked = Pick<TrackingResult, "body" | "width" | "height">;

/** The batter's standing height in picture heights: trunk, thigh and shin at their longest (0.779 of a height), or null. */
export function heightInPicture(tr: Tracked): number | null {
  if (!heights.has(tr.body)) heights.set(tr.body, measured(tr));
  return heights.get(tr.body)!;
}
/** Worked out once for each clip: every tap asks. */
const heights = new WeakMap<Tracked["body"], number | null>();
function measured(tr: Tracked): number | null {
  const aspect = tr.width / tr.height;
  const far = (a: ImgPoint, b: ImgPoint) => (a && b && a[2] >= SURE && b[2] >= SURE ? Math.hypot((a[0] - b[0]) * aspect, a[1] - b[1]) : NaN);
  const sizes: number[] = [];
  for (const fr of tr.body)
    for (const s of ["left", "right"] as const) {
      const [shoulder, hip, knee, ankle] = [fr[J[`${s}_shoulder`]], fr[J[`${s}_hip`]], fr[J[`${s}_knee`]], fr[J[`${s}_ankle`]]] as ImgPoint[];
      const v = far(shoulder!, hip!) + far(hip!, knee!) + far(knee!, ankle!);
      if (Number.isFinite(v)) sizes.push(v);
    }
  if (sizes.length < 5) return null;
  sizes.sort((a, b) => a - b);
  return sizes[Math.floor(0.9 * (sizes.length - 1))]! / 0.779;
}

/** How far a point is from the nearer hand at that moment, in batter's heights; null when the hands or the size aren't known. */
function fromHands(tr: Tracked, frame: number, p: At): number | null {
  const tall = heightInPicture(tr);
  if (!tall) return null;
  const aspect = tr.width / tr.height;
  let best = Infinity;
  for (let f = Math.max(0, frame - 2); f <= Math.min(tr.body.length - 1, frame + 2); f++)
    for (const j of [J.left_wrist, J.right_wrist]) {
      const w = tr.body[f]?.[j];
      if (w && w[2] >= SURE) best = Math.min(best, Math.hypot((w[0] - p[0]) * aspect, w[1] - p[1]) / tall);
    }
  return Number.isFinite(best) ? best : null;
}

export type Tap =
  | { what: "bounce" | "contact" | "after"; frame: number; at: At }
  | { what: "handle"; frame: number; at: At }
  | { what: "toe"; frame: number; at: At; handle: At };

/** What is wrong with a tap, in words for the batter, or null when it can be right. */
export function wrongTap(tr: Tracked, marks: Pick<Marks, "bounce" | "contact">, tap: Tap): string | null {
  if (tap.what === "contact" && marks.bounce && tap.frame <= marks.bounce.frame) return "That is before the bounce. Move on to where the ball meets the bat.";
  if (tap.what === "after" && marks.contact && tap.frame <= marks.contact.frame) return "That is before the ball met the bat. Move on a few pictures.";
  if (tap.what === "contact") {
    const d = fromHands(tr, tap.frame, tap.at);
    if (d !== null && d > BAT_REACH) return "The bat can't reach there. Move to the picture where they meet, then tap the ball.";
  }
  if (tap.what === "handle") {
    const d = fromHands(tr, tap.frame, tap.at);
    if (d !== null && d > HANDS_REACH) return "That is away from the hands. Tap the top hand on the handle.";
  }
  if (tap.what === "toe") {
    const tall = heightInPicture(tr);
    const long = tall ? Math.hypot((tap.at[0] - tap.handle[0]) * (tr.width / tr.height), tap.at[1] - tap.handle[1]) / tall : null;
    if (long !== null && long > BAT_REACH) return "That is longer than a bat. Tap its toe, the far end of the blade.";
    if (long !== null && long < BAT_LEAST) return "That is still the handle. Tap the far end of the blade.";
  }
  return null;
}
