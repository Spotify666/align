// What the evidence viewer draws on the picture: the tracked body, the bat and the ball, the line,
// and the one part a check is about. Only points the tracker saw are drawn (lib/viz.ts), solid
// where it was sure and faint and dotted where it wasn't. Orange is the line, or the part being
// looked at, never both at once; everything else is chalk, or the colour the thing really is.

import { angleAt } from "@/engine/math";
import { BAT as BAT_SIZE } from "@/engine/rig";
import { bodyCentre, semanticToJoint, type Scene } from "@/engine/scene";
import { J, type CaptureObservation, type ImgPoint } from "@/engine/types";
import { BONES, handOnBat, SEEN_MIN, SURE_MIN } from "@/lib/viz";

export interface Layers {
  body: boolean;
  bat: boolean;
  ball: boolean;
  balance: boolean;
}

export interface Drawing {
  /** The canvas in CSS pixels, and the part of the picture shown in it (shares of the picture). */
  size: { w: number; h: number };
  view: { x: number; y: number; w: number; h: number };
  obs: CaptureObservation;
  scene: Scene;
  frame: number;
  /** The picture under the drawing, when there is one. */
  picture: { image: CanvasImageSource; w: number; h: number } | null;
  /** false: the picture alone. */
  tracked: boolean;
  layers: Layers;
  /** A front-foot shot: head, front shoulder, front knee and front foot on one line. */
  line: boolean;
  /** The measure being looked at, if any. */
  look: string | null;
  /** The frame the ball bounced on. */
  bounce: number | null;
}

const FIELD = "#0b0b0a";
const CHALK = "#f4f1e8";
const FAINT = "rgba(244,241,232,0.5)";
const HALO = "rgba(5,5,5,0.55)";
const ORANGE = "#ff6a00";
const WILLOW = "#e7d1a2";
const GRIP = "#8b929b";
const BALL = "#e0452f";

type Joints = Parameters<Scene["get"]>[1];
/** The part of the body each check is about, where a ring says it (the line, the knee and the bat are drawn as themselves). */
const PARTS: Record<string, Joints[]> = {
  sync_spread: ["front_knee", "front_shoulder", "front_ankle"],
  set_late: ["front_knee", "front_shoulder", "front_ankle"],
  stride_length: ["front_ankle"],
  foot_spread: ["front_ankle", "back_ankle"],
  weight_forward: ["front_ankle", "back_ankle"],
  balance_over_feet: ["front_ankle", "back_ankle"],
  head_speed_contact: ["head"],
  trunk_inclination: ["front_shoulder", "front_hip"],
  pelvis_thorax_separation: ["front_shoulder", "back_shoulder", "front_hip", "back_hip"],
  hands_ahead_of_knee: ["front_wrist", "front_knee"],
  contact_ahead_of_knee: ["front_knee"],
  bat_pad_gap: ["front_knee"],
  bfd_back_step: ["back_ankle"],
  bfd_feet_gap: ["front_ankle", "back_ankle"],
  bfd_head: ["head"],
  bfd_tall: ["head"],
  bfd_head_height: ["head"],
  bfd_elbow: ["front_elbow"],
  bfd_hands_eyes: ["front_wrist", "head"],
  bfd_dead_bat: ["front_wrist"],
  bfd_back_first: ["back_ankle", "front_ankle"],
  bfd_set_late: ["head", "front_ankle"],
};
const ON_THE_LINE = new Set(["line_head", "line_shoulder", "line_knee", "line_held"]);
const KNEE: Record<string, "front" | "back"> = { front_knee_flexion: "front", back_knee_extension: "back" };
const OF_THE_BAT = new Set(["bat_angle_contact", "bat_speed_contact"]);

export function drawEvidence(ctx: CanvasRenderingContext2D, d: Drawing): void {
  const { obs, scene, frame, layers, look } = d;
  const { w: W, h: H } = d.size;
  const X = (x: number) => ((x - d.view.x) / d.view.w) * W;
  const Y = (y: number) => ((y - d.view.y) / d.view.h) * H;
  type P = readonly [number, number, number];
  const pt = (p: ImgPoint | undefined): P | null => (p ? [X(p[0]), Y(p[1]), p[2]] : null);
  const body = obs.body[frame] ?? [];
  const joint = (s: Joints): P | null => {
    const p = pt(body[J[semanticToJoint(s, scene.front)]]);
    return p && p[2] >= SEEN_MIN ? p : null;
  };
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  /** A stroke over a thin dark edge, so chalk reads on white pads and orange on a bright sky. */
  const stroke = (pts: ReadonlyArray<readonly [number, number, number?]>, color: string, width: number, dash: number[] = [], edge = true) => {
    const path = () => {
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.stroke();
    };
    ctx.setLineDash(dash);
    if (edge) {
      ctx.strokeStyle = HALO;
      ctx.lineWidth = width + 2.5;
      path();
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    path();
    ctx.setLineDash([]);
  };
  const dot = (p: readonly [number, number, number?], r: number, color: string, edge = true) => {
    ctx.beginPath();
    ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    if (edge) {
      ctx.strokeStyle = HALO;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  };

  // The picture, or the pitch drawn to scale where there is none.
  ctx.fillStyle = FIELD;
  ctx.fillRect(0, 0, W, H);
  if (d.picture) {
    const { image, w, h } = d.picture;
    ctx.drawImage(image, d.view.x * w, d.view.y * h, d.view.w * w, d.view.h * h, 0, 0, W, H);
  } else {
    const [, gy] = scene.toImage({ f: 0, u: 0 });
    stroke([[0, Y(gy)], [W, Y(gy)]], "rgba(244,241,232,0.24)", 1, [], false);
    if (scene.unit === "m" && scene.plane !== "frontal") {
      const [crease] = scene.toImage({ f: 1.22, u: 0 });
      stroke([[X(crease), Y(gy) - 3], [X(crease), Y(gy) + 9]], "rgba(244,241,232,0.55)", 1.5, [], false);
      const [stumps, top] = scene.toImage({ f: 0, u: 0.711 });
      stroke([[X(stumps), Y(gy)], [X(stumps), Y(top)]], "rgba(244,241,232,0.75)", 4, [], false);
    }
  }
  if (!d.tracked) return;

  if (layers.ball) {
    obs.ball.points.forEach((p, i) => {
      const q = pt(p ?? undefined);
      if (q && i !== frame) dot(q, 2, i < frame ? "rgba(244,241,232,0.5)" : "rgba(244,241,232,0.18)", false);
    });
    const landed = d.bounce === null ? null : pt(obs.ball.points[d.bounce] ?? undefined);
    if (landed) {
      ctx.strokeStyle = CHALK;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(landed[0], landed[1], 8, 3.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    const ball = pt(obs.ball.points[frame] ?? undefined);
    if (ball) dot(ball, 5.5, BALL);
  }

  // The bat: where its toe has been, then its handle and blade. Dashed where it was filled in between marks.
  const handle = pt(obs.bat.handle[frame] ?? undefined);
  const toe = pt(obs.bat.toe[frame] ?? undefined);
  if (layers.bat) {
    let run: P[] = [];
    const flush = () => {
      if (run.length > 1) stroke(run, "rgba(231,209,162,0.35)", 1.5, [], false);
      run = [];
    };
    for (let i = Math.max(0, frame - 40); i <= frame; i++) {
      const q = pt(obs.bat.toe[i] ?? undefined);
      if (q) run.push(q);
      else flush();
    }
    flush();
    if (handle && toe) {
      const filled = obs.bat.source === "interpolated" || obs.bat.source === "user_marked";
      const share = 1 - BAT_SIZE.blade / BAT_SIZE.handsToToe;
      const shoulder: P = [handle[0] + (toe[0] - handle[0]) * share, handle[1] + (toe[1] - handle[1]) * share, 1];
      const wide = Math.max(5, Math.hypot(toe[0] - handle[0], toe[1] - handle[1]) * 0.075);
      const held = look !== null && OF_THE_BAT.has(look);
      stroke([shoulder, toe], held ? ORANGE : WILLOW, wide, filled ? [wide * 1.4, wide * 1.6] : []);
      stroke([handle, shoulder], held ? ORANGE : GRIP, Math.max(3, wide * 0.45), filled ? [5, 5] : []);
      // The bat's angle is read against straight up.
      if (held && look === "bat_angle_contact") stroke([[toe[0], toe[1]], [toe[0], toe[1] - Math.hypot(toe[0] - handle[0], toe[1] - handle[1]) * 1.15]], CHALK, 1.5, [4, 5]);
    }
  }

  if (layers.body) {
    for (const [a, b] of BONES) {
      const pa = pt(body[J[a]] ?? undefined);
      const pb = pt(body[J[b]] ?? undefined);
      if (!pa || !pb || Math.min(pa[2], pb[2]) < SEEN_MIN) continue;
      const sure = Math.min(pa[2], pb[2]) >= SURE_MIN;
      stroke([pa, pb], sure ? CHALK : FAINT, sure ? 2.5 : 1.5, sure ? [] : [2, 5], sure);
    }
    // Each hand on the bat: from the wrist to where it holds the handle.
    if (layers.bat)
      for (const w of ["left_wrist", "right_wrist"] as const) {
        const wrist = pt(body[J[w]] ?? undefined);
        const hand = handOnBat(wrist, handle, toe);
        if (wrist && hand) stroke([wrist, hand.grip], hand.sure ? CHALK : FAINT, hand.sure ? 4 : 2, hand.sure ? [] : [2, 4], hand.sure);
      }
    body.forEach((p) => {
      const q = pt(p ?? undefined);
      if (q && q[2] >= SURE_MIN) dot(q, 2.4, CHALK, false);
    });
    const head = joint("head");
    if (head) {
      const sure = head[2] >= SURE_MIN;
      ctx.setLineDash(sure ? [] : [2, 4]);
      ctx.strokeStyle = sure ? CHALK : FAINT;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(head[0], head[1], Math.max(8, W * 0.012), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Balance: straight down from the middle of the body to the ground, and the ground between the feet.
  if (layers.balance) {
    const fa = joint("front_ankle");
    const ba = joint("back_ankle");
    const c = scene.plane === "frontal" ? middleOf(body) : bodyCentre(scene, frame);
    if (c && fa && ba) {
      const [cx, cy] = Array.isArray(c) ? c : scene.toImage(c);
      const ground = Array.isArray(c) ? Math.max(fa[1], ba[1]) : Y(scene.toImage({ f: c.f, u: 0 })[1]);
      stroke([[X(cx), Y(cy)], [X(cx), ground]], CHALK, 1.5, [3, 5]);
      stroke([[fa[0], ground], [ba[0], ground]], CHALK, 2.5);
      dot([X(cx), Y(cy)], 4, CHALK);
    }
  }

  // The line, or the part a check is about.
  const onLine = look === null || ON_THE_LINE.has(look);
  if (d.line && onLine) {
    const parts = (["front_ankle", "front_knee", "front_shoulder", "head"] as const).map(joint);
    if (parts.every((q): q is P => !!q && q[2] >= SURE_MIN)) {
      stroke(parts as P[], ORANGE, 3.5);
      for (const q of parts) dot(q!, 4.5, ORANGE);
      if (look !== null) {
        const foot = parts[0]!;
        const top = Math.min(...parts.map((q) => q![1])) - 18;
        stroke([[foot[0], foot[1]], [foot[0], top]], CHALK, 1.5, [4, 5]);
      }
    }
  }
  if (look === null || onLine) return;
  const knee = KNEE[look];
  if (knee) {
    const [h, k, a] = [joint(`${knee}_hip`), joint(`${knee}_knee`), joint(`${knee}_ankle`)];
    if (!h || !k || !a) return;
    stroke([h, k, a], ORANGE, 3.5);
    dot(k, 5, ORANGE);
    const deg = `${Math.round(angleAt([h[0], -h[1]], [k[0], -k[1]], [a[0], -a[1]]))}°`;
    ctx.font = "600 15px system-ui, sans-serif";
    ctx.lineWidth = 4;
    ctx.strokeStyle = HALO;
    ctx.strokeText(deg, k[0] + 14, k[1] + 5);
    ctx.fillStyle = CHALK;
    ctx.fillText(deg, k[0] + 14, k[1] + 5);
    return;
  }
  for (const s of PARTS[look] ?? []) {
    const q = joint(s);
    if (!q) continue;
    dot(q, 4.5, ORANGE);
    ctx.strokeStyle = ORANGE;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(q[0], q[1], 15, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** The middle of the body seen along the pitch: hips and shoulders, as the engine weighs them. */
function middleOf(body: ReadonlyArray<ImgPoint>): [number, number] | null {
  const [lh, rh, ls, rs] = (["left_hip", "right_hip", "left_shoulder", "right_shoulder"] as const).map((j) => body[J[j]]);
  if (!lh || !rh || !ls || !rs) return null;
  return [0.3 * (lh[0] + rh[0]) + 0.2 * (ls[0] + rs[0]), 0.3 * (lh[1] + rh[1]) + 0.2 * (ls[1] + rs[1])];
}
