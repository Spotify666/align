// Camera cuts inside a tracked shot. Broadcast and edited clips cut between cameras
// (wide shot, close-up, replay). Within one camera shot the batter's box moves and
// grows smoothly; across a cut it jumps. Analysis keeps only the camera shot that
// holds the stroke, so measurements never mix two cameras or two deliveries.

import { J, type ImgPoint } from "@/engine/types";

interface Box {
  cx: number;
  cy: number;
  h: number;
}

function box(body: ImgPoint[], aspect: number): Box | null {
  const pts = body.filter((p): p is NonNullable<ImgPoint> => !!p && p[2] >= 0.4);
  if (pts.length < 8) return null;
  const xs = pts.map((p) => p[0] * aspect);
  const ys = pts.map((p) => p[1]);
  const h = Math.max(...ys) - Math.min(...ys);
  return { cx: (Math.max(...xs) + Math.min(...xs)) / 2, cy: (Math.max(...ys) + Math.min(...ys)) / 2, h };
}

/** Frames read on each side of a jump, and how many joints both sides must share to be compared on those alone. */
const AROUND = 6;
const SHARED = 6;
/**
 * A new camera moves the head, or makes it bigger or smaller. Where it stays put (to this share of the batter's height)
 * and stays as far above the shoulders (within this ratio: the shoulders are read roughly), only the legs or arms were misread.
 */
const HEAD_STAYS = 0.1;
const NECK_STAYS = 1.7;

const median = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1]!;
/** Where each joint was over some frames (the middle of what was seen), for those seen in at least half of the frames with a batter. */
function settled(frames: ImgPoint[][], aspect: number): Array<[number, number] | null> {
  const seen = frames.filter((b) => box(b, aspect));
  return Array.from({ length: seen[0]?.length ?? 0 }, (_, k) => {
    const at = seen.map((b) => b[k]).filter((p): p is NonNullable<ImgPoint> => !!p && p[2] >= 0.4);
    return at.length * 2 >= seen.length ? [median(at.map((p) => p[0])), median(at.map((p) => p[1]))] : null;
  });
}
const jumped = (a: Box, b: Box, tol: number) => {
  const scale = b.h / Math.max(1e-3, a.h);
  const shift = Math.hypot(b.cx - a.cx, b.cy - a.cy) / Math.max(b.h, a.h);
  return scale > 1.35 * tol || scale < 1 / (1.35 * tol) || shift > 0.45 * tol;
};
/** Does the batter stay where a jump put them? A new camera does that; a frame or two misread, or feet the tracker stops being sure of, doesn't. */
function stays(body: ImgPoint[][], i: number, aspect: number): boolean {
  const before = settled(body.slice(Math.max(0, i - AROUND), i), aspect);
  const after = settled(body.slice(i, i + AROUND), aspect);
  const tall = Math.max(0, ...body.slice(Math.max(0, i - AROUND), i).map((b) => box(b, aspect)?.h ?? 0));
  const [p, q] = [before[J.nose], after[J.nose]];
  const neck = (pts: typeof before) => {
    const [n, l, r] = [pts[J.nose], pts[J.left_shoulder], pts[J.right_shoulder]];
    const ys = [l, r].filter((s) => !!s).map((s) => s[1]);
    return n && ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length - n[1] : NaN;
  };
  const grew = neck(after) / neck(before);
  if (p && q && Math.hypot((q[0] - p[0]) * aspect, q[1] - p[1]) < HEAD_STAYS * tall && grew < NECK_STAYS && grew > 1 / NECK_STAYS) return false;
  const both = before.map((p, k) => !!p && !!after[k]);
  if (both.filter(Boolean).length < SHARED) return true;
  const over = (pts: typeof before) => {
    const kept = pts.filter((p, k): p is [number, number] => both[k]! && !!p);
    const [xs, ys] = [kept.map((p) => p[0] * aspect), kept.map((p) => p[1])];
    return { cx: (Math.max(...xs) + Math.min(...xs)) / 2, cy: (Math.max(...ys) + Math.min(...ys)) / 2, h: Math.max(...ys) - Math.min(...ys) };
  };
  return jumped(over(before), over(after), 1);
}

/** Frame indices where a new camera shot starts (a jump in the batter's position or size that lasts). */
export function cutsIn(body: ImgPoint[][], aspect: number): number[] {
  const cuts: number[] = [];
  let last: { b: Box; i: number } | null = null;
  for (let i = 0; i < body.length; i++) {
    const b = box(body[i]!, aspect);
    if (!b) continue;
    // Smooth zooms change size a few percent per frame; a cut changes it at once.
    if (last && jumped(last.b, b, 1 + 0.05 * Math.min(i - last.i, 6)) && stays(body, i, aspect)) cuts.push(i);
    last = { b, i };
  }
  return cuts;
}

/**
 * The [start, end) frame range of the camera shot that holds `keyFrame` (the stroke). A
 * long stretch with the batter lost (a zoom-out, a cut to something else, an occlusion:
 * at least `maxGap` frames, default a third of `minFrames`) ends a piece like a cut does.
 * `pictureCuts` adds cuts seen in the picture itself (see picture-cuts.ts): a pose read
 * inside the old crop can look continuous across a cut.
 * The stroke's own piece is always the one returned, however short: any other piece is
 * another moment, often another person, and a short piece is reported as such by the
 * recording check rather than swapped for something that isn't the stroke.
 */
export function strokeSegment(
  body: ImgPoint[][],
  aspect: number,
  keyFrame: number,
  minFrames: number,
  maxGap = Math.max(4, Math.round(minFrames / 3)),
  pictureCuts: number[] = [],
): [number, number] {
  const seen = body.map((b) => box(b, aspect) !== null);
  const cuts = new Set([...cutsIn(body, aspect), ...pictureCuts]);
  // Pieces of frames between cuts and long gaps, trimmed to where the batter is seen.
  const segs: Array<[number, number]> = [];
  let start = -1;
  let lastSeen = -1;
  for (let i = 0; i <= body.length; i++) {
    const end = i === body.length;
    if (!end && seen[i] && cuts.has(i) && start >= 0) {
      segs.push([start, lastSeen + 1]);
      start = -1;
    }
    if (!end && seen[i]) {
      if (start < 0) start = i;
      lastSeen = i;
    } else if (start >= 0 && (end || i - lastSeen >= maxGap)) {
      segs.push([start, lastSeen + 1]);
      start = -1;
    }
  }
  if (!segs.length) return [0, body.length];
  // The piece holding the stroke (or, when the stroke falls in a gap, the nearest piece).
  const dist = ([a, b]: [number, number]) => (keyFrame < a ? a - keyFrame : keyFrame >= b ? keyFrame - b + 1 : 0);
  return segs.reduce((best, sg) => (dist(sg) < dist(best) ? sg : best), segs[0]!);
}

/**
 * Was a kept stretch ended, on either side, by a cut seen in the picture? A body that jumps while the picture carries on
 * is the tracker losing the batter (small, blurred, someone in front), and the video isn't to blame for that.
 */
export function endsAtCut(body: ImgPoint[][], aspect: number, [from, to]: [number, number], pictureCuts: number[]): boolean {
  const seen = (i: number) => box(body[i]!, aspect) !== null;
  let before = from - 1;
  while (before >= 0 && !seen(before)) before--;
  let after = to;
  while (after < body.length && !seen(after)) after++;
  return pictureCuts.some((c) => c > 0 && ((c > before && c <= from) || (c >= to && c <= after)));
}
