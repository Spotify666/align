// Every picture of a shot in a report is drawn here: the clip's own picture where there is one, the
// batter in kit standing in the same place where there isn't, and the same figure turned round in
// 3D. What goes over it follows the reader's age group (lib/age-view.ts). The owner, 2026-12-25: "I
// see too much dissection. It should be based on age group so visual feed is appropriate." So the
// batter is always a whole person; the ring and the arrow say the one thing to fix; the points,
// the paths and the balance are drawn only for someone who switched them on.
//
// Orange is what Aline says: the line, and the ring with its arrow. Everything else is chalk (ink on
// paper), or the colour the thing really is.

import { BONES, type Pose, type V3 } from "@/engine/pose-model";
import { add, mul } from "@/engine/rig";
import { semanticToJoint, type SemanticJoint } from "@/engine/scene";
import { J, type CaptureObservation, type ImgPoint } from "@/engine/types";
import type { Shown } from "@/lib/age-view";
import { asFilmed, poseAt, standsAt, turnedTo, type BatterTrack, type View } from "@/lib/batter-track";
import { headCentre } from "@/lib/mannequin";
import { toScreen } from "@/lib/motion/view";
import type { ShotMark, Spot } from "@/lib/shot-mark";
import { drawPart, handOnBat, SEEN_MIN, SURE_MIN } from "@/lib/viz";
import type { Camera } from "../model/mannequin-view";
import type { Paint } from "./batter-painter";

export interface ShotDrawing {
  /** The canvas, in CSS pixels. */
  size: { w: number; h: number };
  obs: CaptureObservation;
  track: BatterTrack;
  /** Part of the way between two frames while the figure plays. */
  frame: number;
  /** The clip's own picture of that frame, when there is one: the figure is drawn when there isn't. */
  picture: { image: CanvasImageSource; w: number; h: number } | null;
  /** The part of the picture shown, in shares of it. */
  view: View;
  /** Seen from here, rather than from where the clip was filmed. */
  camera?: Camera | null;
  /** The ground under the figure: a line with the stumps and the crease where the clip was marked with them; the line alone; or a strip of pitch, for a figure turned round in 3D. */
  ground?: "marked" | "line" | "strip";
  /** What draws the batter. Undefined: still on its way. Null: this device can't, so the tracked points are drawn instead. */
  paint: Paint | null | undefined;
  shown: Shown;
  mark: ShotMark | null;
  /** An earlier shot to see through this one, standing where this batter stands. */
  earlier?: { pose: Pose | null } | null;
  /** For paper: ink on a light page. */
  light?: boolean;
}

interface Inks {
  field: string;
  line: string;
  faint: string;
  halo: string;
  accent: string;
}
const DARK: Inks = { field: "#0b0b0a", line: "#f4f1e8", faint: "rgba(244,241,232,0.5)", halo: "rgba(5,5,5,0.6)", accent: "#ff6a00" };
const LIGHT: Inks = { field: "#f4f1e8", line: "#1a1a18", faint: "rgba(5,5,5,0.45)", halo: "rgba(255,255,255,0.85)", accent: "#b54700" };
const WILLOW = "#e7d1a2";
const BALL = "#e0452f";

/** How big a ring is, in body heights: what it goes round fits inside. */
const RING: Partial<Record<Spot, number>> = { head: 0.095, ball: 0.055, bat: 0.075, front_hip: 0.11, back_hip: 0.11, front_shoulder: 0.075, back_shoulder: 0.075, front_wrist: 0.085, back_wrist: 0.085, front_ankle: 0.08, back_ankle: 0.08 };
const RING_ELSE = 0.07;
/** The shortest arrow that can be read (pixels): a smaller move still shows which way. */
const ARROW_MIN = 26;
/** Turned so that a move goes mostly toward or away from the eye, an arrow would point the wrong way: with less than this share of it left, only the ring is drawn. */
const ACROSS_MIN = 0.4;
/** The bat's path: this many frames of it. */
const TRAIL = 40;

type XY = readonly [number, number];
/** A place on the drawing, and how sure the tracker was of it. */
type Place = readonly [x: number, y: number, sure: number];

export function drawShot(ctx: CanvasRenderingContext2D, d: ShotDrawing): void {
  const { size, obs, track, picture, shown, mark } = d;
  const ink = d.light ? LIGHT : DARK;
  const last = obs.body.length - 1;
  const at = Math.max(0, Math.min(last, d.frame));
  const frame = Math.round(at);
  const pen = penFor(ctx, ink);
  const filmed = asFilmed(track, d.view, size);
  const camera = d.camera ?? filmed;
  const pose = poseAt(track, picture ? frame : at);

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.fillStyle = ink.field;
  ctx.fillRect(0, 0, size.w, size.h);
  if (picture) drawPart(ctx, picture, d.view, { x: 0, y: 0, w: size.w, h: size.h });
  else ground(pen, ink, track, camera, size, d.ground ?? "marked");

  // Where each part of the batter is: on the clip's own picture the points as they were tracked,
  // which is what the analysis read; on the figure, the figure's own.
  const X = (x: number) => ((x - d.view.x) / d.view.w) * size.w;
  const Y = (y: number) => ((y - d.view.y) / d.view.h) * size.h;
  const onPicture = (p: ImgPoint | undefined): Place | null => (p ? [X(p[0]), Y(p[1]), p[2]] : null);
  const inSpace = (p: V3, sure = 1): Place => [...toScreen(camera, p), sure];
  const seen = (joint: SemanticJoint) => obs.body[frame]?.[J[semanticToJoint(joint, track.scene.front)]];
  const place = (joint: SemanticJoint): Place | null => (picture ? onPicture(seen(joint)) : pose && inSpace(pose[joint], seen(joint)?.[2] ?? 0));
  const ball = (i: number): Place | null => {
    if (picture) return onPicture(obs.ball.points[i] ?? undefined);
    const p = track.ball[i];
    return p ? inSpace(p) : null;
  };
  const bat = (i: number): readonly [Place, Place] | null => {
    if (picture) {
      const [h, t] = [onPicture(obs.bat.handle[i] ?? undefined), onPicture(obs.bat.toe[i] ?? undefined)];
      return h && t ? [h, t] : null;
    }
    const p = i === frame ? pose : track.poses[i];
    return p?.bat_handle && p.bat_toe ? [inSpace(p.bat_handle), inSpace(p.bat_toe)] : null;
  };
  /** Pixels to a body height, here. */
  const scale = camera.scale * (picture && !d.camera ? (track.tall[frame] ?? track.picture.tall) / track.picture.tall : 1);

  // The batter.
  if (!picture) {
    if (d.paint) {
      if (d.earlier?.pose) d.paint(ctx, d.earlier.pose, camera, true);
      if (pose) d.paint(ctx, pose, camera);
    }
    const b = ball(frame);
    if (b) pen.dot(b, Math.max(3, 0.021 * scale), BALL, false);
  }

  if (shown.path) {
    pen.track(Array.from({ length: Math.min(TRAIL, frame) + 1 }, (_, k) => bat(frame - Math.min(TRAIL, frame) + k)?.[1] ?? null), "rgba(231,209,162,0.8)", 2);
    const flight = obs.ball.points.map((_, i) => ball(i));
    pen.track(flight.slice(0, frame + 1), ink.line, 2);
    pen.track(flight.slice(frame), ink.faint, 1.5, [2, 6]);
    if (picture && flight[frame]) pen.dot(flight[frame], 5, BALL);
  }
  if (shown.points || (!picture && d.paint === null)) points(pen, ink, place, bat(frame));
  if (shown.balance) balance(pen, ink, place);
  if (shown.line) {
    const line = (["front_ankle", "front_knee", "front_shoulder", "head"] as const).map(place);
    if (line.every((q): q is Place => !!q && q[2] >= SURE_MIN)) {
      pen.stroke(line, ink.accent, 3.5);
      for (const q of line) pen.dot(q, 4, ink.accent);
    }
  }
  if (mark && mark.frame === frame) {
    const spots = mark.at.map((s): Place | null => {
      if (s === "ball") return ball(frame);
      const b = s === "bat" ? bat(frame) : null;
      if (s === "bat") return b && [b[0][0] + 0.7 * (b[1][0] - b[0][0]), b[0][1] + 0.7 * (b[1][1] - b[0][1]), 1];
      const q = place(s);
      if (s !== "head" || !q || !pose) return q;
      // The tracked point is the nose: the ring goes round the head.
      const [n, c] = [toScreen(camera, pose.head), toScreen(camera, headCentre(pose))];
      const k = scale / camera.scale;
      return [q[0] + (c[0] - n[0]) * k, q[1] + (c[1] - n[1]) * k, q[2]];
    });
    const there = spots.filter((q): q is Place => !!q && q[2] >= SEEN_MIN);
    if (there.length) {
      const middle: XY = [there.reduce((a, q) => a + q[0], 0) / there.length, there.reduce((a, q) => a + q[1], 0) / there.length];
      const move = mark.move && by(camera, add(mul(filmed.right, mark.move[0] * filmed.flip), [0, mark.move[1], 0]), scale);
      const across = mark.move && move ? Math.hypot(...move) / (Math.hypot(...mark.move) * scale) : 0;
      ring(ctx, ink, middle, (RING[mark.at[0]!] ?? RING_ELSE) * scale, across >= ACROSS_MIN ? move : null);
    }
  }
}

/** A step in space, as it goes on the drawing. */
const by = (c: Camera, v: V3, scale: number): XY => {
  const dot = (a: V3) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2];
  return [dot(c.right) * scale * c.flip, -dot(c.up) * scale];
};

/** Turned round the middle of where the batter stands, all of them in the picture whichever way it is turned. */
export function turnedCamera(track: BatterTrack, size: { w: number; h: number }, { yaw, pitch }: { yaw: number; pitch: number }): Camera {
  return turnedTo(track, standsAt(track), size, Math.min(size.h / 1.45, size.w / 1.5), yaw, pitch);
}

type Pen = ReturnType<typeof penFor>;
function penFor(ctx: CanvasRenderingContext2D, ink: Inks) {
  /** A line over a thin edge of the page's own colour, so it reads on white pads and on a bright sky. */
  const stroke = (pts: ReadonlyArray<XY | Place>, color: string, width: number, dash: number[] = [], edge = true) => {
    if (pts.length < 2) return;
    const path = () => {
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.stroke();
    };
    ctx.setLineDash(dash);
    if (edge) {
      ctx.strokeStyle = ink.halo;
      ctx.lineWidth = width + 2.5;
      path();
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    path();
    ctx.setLineDash([]);
  };
  const dot = (p: XY | Place, r: number, color: string, edge = true) => {
    ctx.beginPath();
    ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    if (!edge) return;
    ctx.strokeStyle = ink.halo;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  };
  /** Where something went, broken wherever it wasn't seen. */
  const track = (pts: ReadonlyArray<Place | null>, color: string, width: number, dash: number[] = []) => {
    let run: Place[] = [];
    for (const p of [...pts, null]) {
      if (p) run.push(p);
      else {
        stroke(run, color, width, dash, false);
        run = [];
      }
    }
  };
  return { stroke, dot, track };
}

function ground(pen: Pen, ink: Inks, track: BatterTrack, camera: Camera, size: { w: number; h: number }, kind: NonNullable<ShotDrawing["ground"]>) {
  const { pitch } = track;
  const line = (a: V3, b: V3, color: string, width: number) => pen.stroke([toScreen(camera, a), toScreen(camera, b)], color, width, [], false);
  if (kind !== "strip") {
    pen.stroke([[0, camera.groundY], [size.w, camera.groundY]], ink.faint, 1, [], false);
    if (!pitch || kind === "line") return;
    const crease = pitch.stumps + 1.22 * pitch.metre;
    const [x] = toScreen(camera, [crease, 0, 0]);
    pen.stroke([[x, camera.groundY - 2], [x, camera.groundY + 8]], ink.faint, 1.5, [], false);
    line([pitch.stumps, 0, 0], [pitch.stumps, 0.711 * pitch.metre, 0], WILLOW, Math.max(2, 0.03 * camera.scale * pitch.metre));
    return;
  }
  // A pitch is 3.05 m across; without its markings, a batter 1.75 m tall gives a metre's length.
  const metre = pitch?.metre ?? 1 / 1.75;
  const [mid] = standsAt(track);
  const half = 1.525 * metre;
  const [from, to] = [mid - 1.3, mid + 2.2];
  for (const z of [-half, half]) line([from, 0, z], [to, 0, z], ink.faint, 1);
  if (!pitch) {
    for (const x of [from, to]) line([x, 0, -half], [x, 0, half], ink.faint, 1);
    return;
  }
  const [crease, bowling] = [pitch.stumps + 1.22 * metre, pitch.stumps];
  line([crease, 0, -half * 1.15], [crease, 0, half * 1.15], ink.line, 1.5);
  line([bowling, 0, -1.32 * metre], [bowling, 0, 1.32 * metre], ink.faint, 1.5);
  for (const z of [-0.114, 0, 0.114]) line([bowling, 0, z * metre], [bowling, 0.711 * metre, z * metre], WILLOW, Math.max(1.5, 0.036 * metre * camera.scale));
}

/** Every point the tracker saw, joined up: solid where it was sure, faint and dotted where it wasn't, nothing where it saw nothing (lib/viz.ts). */
function points(pen: Pen, ink: Inks, place: (j: SemanticJoint) => Place | null, bat: readonly [Place, Place] | null) {
  for (const [a, b] of [...BONES, ["front_shoulder", "front_hip"], ["back_shoulder", "back_hip"]] as Array<readonly [SemanticJoint, SemanticJoint]>) {
    const [p, q] = [place(a), place(b)];
    const sure = Math.min(p?.[2] ?? 0, q?.[2] ?? 0);
    if (p && q && sure >= SEEN_MIN) pen.stroke([p, q], sure >= SURE_MIN ? ink.line : ink.faint, sure >= SURE_MIN ? 2.5 : 1.5, sure >= SURE_MIN ? [] : [2, 5], sure >= SURE_MIN);
  }
  for (const joint of new Set(BONES.flat())) {
    const p = place(joint);
    if (p && p[2] >= SURE_MIN) pen.dot(p, 3, ink.line, false);
  }
  const head = place("head");
  if (head && head[2] >= SEEN_MIN) pen.dot(head, 4, head[2] >= SURE_MIN ? ink.line : ink.faint);
  if (!bat) return;
  pen.stroke(bat, WILLOW, 3);
  // Each hand on the bat: from the wrist to where it holds the handle.
  for (const joint of ["front_wrist", "back_wrist"] as const) {
    const wrist = place(joint);
    const hand = wrist && handOnBat([...wrist], [...bat[0]], [...bat[1]]);
    if (wrist && hand) pen.stroke([wrist, hand.grip], hand.sure ? ink.line : ink.faint, hand.sure ? 3 : 1.5, hand.sure ? [] : [2, 4], hand.sure);
  }
}

/** Balance: straight down from the middle of the body, to the ground between the feet. */
function balance(pen: Pen, ink: Inks, place: (j: SemanticJoint) => Place | null) {
  const [fh, bh, fs, bs, fa, ba] = (["front_hip", "back_hip", "front_shoulder", "back_shoulder", "front_ankle", "back_ankle"] as const).map(place);
  if (!fh || !bh || !fs || !bs || !fa || !ba || Math.min(fh[2], bh[2], fs[2], bs[2]) < SURE_MIN) return;
  // Weighed as the engine weighs it (engine/scene.ts, bodyCentre).
  const middle: XY = [0.3 * (fh[0] + bh[0]) + 0.2 * (fs[0] + bs[0]), 0.3 * (fh[1] + bh[1]) + 0.2 * (fs[1] + bs[1])];
  // The ground there, along the line from foot to foot.
  const along = Math.abs(fa[0] - ba[0]) > 1 ? Math.max(0, Math.min(1, (middle[0] - ba[0]) / (fa[0] - ba[0]))) : 0.5;
  pen.stroke([ba, fa], ink.line, 2);
  pen.stroke([middle, [middle[0], ba[1] + (fa[1] - ba[1]) * along]], ink.line, 1.5, [3, 5]);
  pen.dot(middle, 4.5, ink.line);
}

/** The ring round what to fix, and the arrow from its edge the way it should go, as far as it should go. */
function ring(ctx: CanvasRenderingContext2D, ink: Inks, [x, y]: XY, r: number, move: XY | null) {
  const passes: Array<[string, number]> = [[ink.halo, 7], [ink.accent, 3.5]];
  const long = move ? Math.hypot(...move) : 0;
  const [ux, uy] = move && long > 0 ? [move[0] / long, move[1] / long] : [0, 0];
  const start: XY = [x + ux * (r + 5), y + uy * (r + 5)];
  const reach = Math.max(ARROW_MIN, long);
  const tip: XY = [start[0] + ux * reach, start[1] + uy * reach];
  for (const [color, width] of passes) {
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    if (!long) continue;
    const head = 11;
    ctx.beginPath();
    ctx.moveTo(...start);
    ctx.lineTo(tip[0] - ux * head, tip[1] - uy * head);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(...tip);
    ctx.lineTo(tip[0] - ux * head * 1.4 - uy * head * 0.8, tip[1] - uy * head * 1.4 + ux * head * 0.8);
    ctx.lineTo(tip[0] - ux * head * 1.4 + uy * head * 0.8, tip[1] - uy * head * 1.4 - ux * head * 0.8);
    ctx.closePath();
    ctx.fill();
    if (color === ink.halo) ctx.stroke();
  }
}
