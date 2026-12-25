// What every picture of a clip shares: which part of it holds the batter, how sure a tracked point
// must be to be drawn, the hand on the bat, and the names of the shot's moments.
import { th } from "@/engine/registry";
import type { CaptureObservation } from "@/engine/types";

/**
 * How sure the tracker must be of a point to draw it. Below SEEN_MIN it wasn't seen and is not
 * drawn at all; between SEEN_MIN and SURE_MIN it is drawn faint and dotted; from SURE_MIN (the
 * engine's own cut-off, below which a point is not used in any measure) it is drawn solid.
 * Every picture of the tracked points follows the same rule (components/report/shot-stage.ts).
 */
export const SEEN_MIN = 0.2;
export const SURE_MIN = th("tracking.joint_min_conf");

/** The part of a picture (in shares of it) that holds the whole batter with room round them, at `shape` (width ÷ height). Null when too little of them was seen. */
export function batterCrop(body: CaptureObservation["body"][number] | undefined, media: { width: number; height: number }, shape: number): { x: number; y: number; w: number; h: number } | null {
  const pts = (body ?? []).filter((q) => !!q && q[2] >= 0.3) as Array<[number, number, number]>;
  if (pts.length < 6) return null;
  const aspect = media.width / Math.max(1, media.height);
  const xs = pts.map((q) => q[0]);
  const ys = pts.map((q) => q[1]);
  const wide = Math.max(...xs) - Math.min(...xs);
  const w = Math.max(((Math.max(...ys) - Math.min(...ys)) * 1.35 * shape) / aspect, wide * 1.3);
  const h = (w * aspect) / shape;
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2 - w / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 - h / 2, w, h };
}

/**
 * The part of the picture that holds the batter and the bat through the whole clip, with room round
 * them, and its shape (width ÷ height): what every picture of a clip shows, so the batter is large
 * on a phone and stays put while the shot plays. The nose is the highest point tracked, so the most
 * room is above it. Null when too little of them was seen.
 */
export function shotCrop(obs: Pick<CaptureObservation, "body" | "bat" | "media">): { x: number; y: number; w: number; h: number; shape: number } | null {
  const pts = [...obs.body.flat().filter((q) => !!q && q[2] >= 0.3), ...obs.bat.handle, ...obs.bat.toe].filter((q) => !!q) as Array<[number, number, number]>;
  if (pts.length < 6) return null;
  const aspect = obs.media.width / Math.max(1, obs.media.height);
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, y] of pts) [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
  const tall = y1 - y0;
  [y0, y1] = [y0 - tall * 0.18, y1 + tall * 0.08];
  [x0, x1] = [x0 - (tall * 0.12) / aspect, x1 + (tall * 0.12) / aspect];
  const shape = Math.max(SHAPE.tallest, Math.min(SHAPE.widest, ((x1 - x0) * aspect) / (y1 - y0)));
  const h = Math.max(y1 - y0, ((x1 - x0) * aspect) / shape);
  const w = (h * shape) / aspect;
  // Any height to spare goes above: the feet stay near the bottom edge.
  return { x: (x0 + x1) / 2 - w / 2, y: y1 - h, w, h, shape };
}
/** A picture of a shot is never narrower or wider than this (width ÷ height): it has to fit a phone held upright, with its controls. */
const SHAPE = { tallest: 0.8, widest: 1.25 } as const;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/**
 * Draws the part of a picture that is in view (`part`, in shares of it) into `to` (the canvas's own
 * units). Asked for more than there is, some phones draw nothing, so only what is there is asked for.
 */
export function drawPart(ctx: CanvasRenderingContext2D, p: { image: CanvasImageSource; w: number; h: number }, part: Box, to: Box): void {
  const [x0, x1] = [Math.max(0, part.x), Math.min(1, part.x + part.w)];
  const [y0, y1] = [Math.max(0, part.y), Math.min(1, part.y + part.h)];
  if (x1 <= x0 || y1 <= y0) return;
  const [kx, ky] = [to.w / part.w, to.h / part.h];
  ctx.drawImage(p.image, x0 * p.w, y0 * p.h, (x1 - x0) * p.w, (y1 - y0) * p.h, to.x + (x0 - part.x) * kx, to.y + (y0 - part.y) * ky, (x1 - x0) * kx, (y1 - y0) * ky);
}

/** The moments of a shot in everyday words. The engine's own short labels stay in its stored results. */
export const EVENT_LABEL: Record<string, string> = {
  setup: "Set up",
  trigger: "First move",
  bounce: "Bounce",
  front_foot_plant: "Foot down",
  back_foot_commit: "Back foot",
  backswing_top: "Backlift",
  downswing_onset: "Downswing",
  contact: "Contact",
  follow_through: "Follow-through",
  recovery: "Recovery",
};

/** The same names inside a sentence the engine wrote about its moments ("Contact and Follow fall on the same frame…"). */
export const momentWords = (text: string): string =>
  text
    .replace(/\bTrigger\b/g, EVENT_LABEL.trigger!)
    .replace(/\bPlant\b/g, EVENT_LABEL.front_foot_plant!)
    .replace(/\bFollow\b(?!-)/g, EVENT_LABEL.follow_through!)
    .replace(/\bTop\b(?= (and|was|fall|timing)|$)/g, EVENT_LABEL.backswing_top!)
    .replace(/this marker/g, "this moment");

/** What the engine looked for to place a moment, in everyday words. */
const FOUND_BY: Record<string, string> = {
  "first analysed frame": "the start of the clip",
  "first foot speed above threshold": "the first move of a foot",
  "first foot movement that keeps going": "the first move of a foot that keeps going",
  "front ankle speed settles after forward stride": "the front foot stopping after its stride",
  "front foot stops moving in the picture": "the front foot stopping in the picture",
  "back ankle moves toward stumps": "the back foot moving toward the stumps",
  "back foot starts toward the stumps and keeps going": "the back foot moving toward the stumps",
  "ball vertical velocity reverses near ground": "the ball turning up off the ground",
  "marked by user": "your mark",
  "highest bat toe before contact": "the bat at its highest before contact",
  "highest hands (bat not tracked)": "the hands at their highest; the bat wasn't followed",
  "bat–ball proximity": "the bat and ball meeting",
  "ball deflection": "the ball changing direction",
  "estimated from the hands' downswing (bat and ball not seen)": "the hands coming down; the bat and ball weren't followed",
  "estimated from the lowest head position (bat and ball not seen)": "the head at its lowest; the bat and ball weren't followed",
  "set position: front foot, knee and shoulder all arrived (bat and ball not seen)": "the front foot, knee and shoulder all arriving; the bat and ball weren't followed",
  "bat low-point proxy (no ball)": "the bat at its lowest; the ball wasn't followed",
  "bat starts descending": "the bat starting down",
  "peak bat/hand height after contact": "the bat at its highest after contact",
  "bat speed settles": "the bat coming to rest",
  "end of clip": "the end of the clip",
};
export const foundBy = (method: string): string => FOUND_BY[method] ?? method.replace("–", " and ");

/**
 * The hand on a tracked bat, as the evidence viewer draws it (2026-11-20): from a tracked wrist to
 * the nearest point of the bat's handle, where a hand holds it. A pose tracker's wrist sits a hand's
 * length behind the grip, so without it the wrist reads as floating off the handle. Drawn only when
 * both the wrist and the bat were tracked and the wrist is within a hand and a half of the handle
 * (about 0.15 of the bat's length, from the handle mark to a third of the way down); otherwise
 * nothing, so a hand that isn't on the bat is never drawn on it. `sure` is false when the wrist or
 * the bat is below the sure confidence: the hand is drawn dotted. It joins two measured things and
 * adds no landmark: nothing reads it but the drawing.
 */
export function handOnBat(wrist: readonly [number, number, number] | null, handle: readonly [number, number, number] | null, toe: readonly [number, number, number] | null): { grip: [number, number]; sure: boolean } | null {
  if (!wrist || !handle || !toe || wrist[2] < SEEN_MIN || Math.min(handle[2], toe[2]) < SEEN_MIN) return null;
  const d = [toe[0] - handle[0], toe[1] - handle[1]];
  const L2 = d[0]! * d[0]! + d[1]! * d[1]!;
  if (L2 < 1e-9) return null;
  const s = Math.max(-0.08, Math.min(0.33, ((wrist[0] - handle[0]) * d[0]! + (wrist[1] - handle[1]) * d[1]!) / L2));
  const grip: [number, number] = [handle[0] + d[0]! * s, handle[1] + d[1]! * s];
  if (Math.hypot(wrist[0] - grip[0], wrist[1] - grip[1]) > HAND_REACH * Math.sqrt(L2)) return null;
  return { grip, sure: Math.min(wrist[2], handle[2], toe[2]) >= SURE_MIN };
}
/** How far a wrist may be from the handle and still be drawn holding it, as a share of the bat's length (a hand and a half). */
export const HAND_REACH = 0.15;
