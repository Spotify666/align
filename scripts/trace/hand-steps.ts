// The bat, the gloves and the forearms of the landing page's tracing, drawn as line art from the
// solved hold (2026-12-22, the owner: "the motion of the illustrations near the hands, wrist along
// with bat dynamics still seem off").
//
// The tracing outlines the batter as one shape: the bat came out as a box floating by the pad, both
// hands as one blob, and the forearms were lost inside the shirt. The hold (public/art/motion-ffd-
// hold.json, scripts/trace/hold.py) is solved from this same clip: where the bat's edges and toe, the
// hands and the elbows are in the picture, frame by frame. Here the shot-model figure's own gloves,
// forearms and bat (src/lib/mannequin.ts) are put on it and drawn the way the tracing is drawn, over the
// traced ones. Written by `node scripts/trace/hands.mjs`.

import { BAT, batFrame } from "@/engine/rig";
import type { Pose, V3 } from "@/engine/pose-model";
import { mannequinParts, type Part } from "@/lib/mannequin";

/** One step of the drawing: "e" clear this area and a wide margin round it, "f" clear it and a narrow one, "o" an outlined shape, "l" a line. */
export type HandStep = [op: "e" | "f" | "o" | "l", d: string];

export interface HoldFrame { frame: number; joints: Record<string, V3>; handle: V3; dir: V3; face: V3 }

/** The picture's pixels for a point in standing body heights (scripts/trace/hold.py: to_px). */
export const SCALE = 596.7 * 1.1;
const px = (p: V3): P2 => [SCALE * p[0] + 512.6, 695.3 - SCALE * p[1]];
type P2 = [number, number];

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => mul(a, 1 / (Math.hypot(...a) || 1));

const path = (pts: P2[], close = true) => {
  const q = pts.map(([x, y]) => [Math.round(x), Math.round(y)] as const);
  let d = `M${q[0]![0]} ${q[0]![1]}l`;
  const steps: string[] = [];
  for (let i = 1; i < q.length; i++) {
    const [dx, dy] = [q[i]![0] - q[i - 1]![0], q[i]![1] - q[i - 1]![1]];
    if (dx || dy) steps.push(`${dx} ${dy}`);
  }
  d += steps.join(" ") || "0 0";
  return close ? `${d}z` : d;
};

/** The outline of points in the picture (their convex hull). */
function hull(pts: P2[]): P2[] {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (xs: P2[]) => {
    const out: P2[] = [];
    for (const p of xs) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2]!, out[out.length - 1]!];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(s), ...half(s.reverse())];
}

const disc = (c: V3, r: number, n = 12): P2[] => {
  const [x, y] = px(c);
  return Array.from({ length: n }, (_, i) => [x + r * SCALE * Math.cos((i * 2 * Math.PI) / n), y + r * SCALE * Math.sin((i * 2 * Math.PI) / n)]);
};
/** A tapered limb seen from the side camera. */
const limb = (p: Part, n = 14) => hull([...disc(p.a, p.r, n), ...disc(p.b, p.r2, n)]);
/** An ellipsoid's edge in the picture. */
function oval(p: Part, n = 14): P2[] {
  const along = sub(p.b, p.a);
  const length = Math.hypot(...along);
  const y = length > 1e-9 ? mul(along, 1 / length) : ([0, 1, 0] as V3);
  const w = p.across ?? ([1, 0, 0] as V3);
  const x = unit(sub(w, mul(y, dot(w, y))));
  const axes = [mul(x, p.r), mul(y, Math.max(length / 2, p.r)), mul(cross(x, y), p.depth ?? p.r)];
  const [cx, cy] = px(mul(add(p.a, p.b), 0.5));
  return Array.from({ length: n }, (_, i) => {
    const a = (i * 2 * Math.PI) / n;
    const [nx, ny] = [Math.cos(a), Math.sin(a)];
    const on = axes.map((u) => u[0] * nx + u[1] * ny);
    const h = Math.hypot(...on) || 1;
    return [cx + (SCALE * axes.reduce((s, u, k) => s + u[0] * on[k]!, 0)) / h, cy - (SCALE * axes.reduce((s, u, k) => s + u[1] * on[k]!, 0)) / h] as P2;
  });
}

/** The two sides of a forearm (a loft of flat slices), elbow to wrist. */
function sides(p: Part): [P2[], P2[]] {
  const [ax, ay] = px(p.a);
  const [bx, by] = px(p.b);
  const L = Math.hypot(bx - ax, by - ay) || 1;
  const n: P2 = [-(by - ay) / L, (bx - ax) / L];
  // A sleeve is looser than the arm in it, most of all by the elbow, where the traced shirt's edge runs on into it.
  const loose = [1.4, 1.25, 1.12, 1, 1];
  const at = p.rings!.map((r, i) => {
    const c = px(r.c);
    const h = loose[i]! * SCALE * Math.hypot(r.w[0] * n[0] - r.w[1] * n[1], r.d[0] * n[0] - r.d[1] * n[1]);
    return [c, h] as const;
  });
  return [at.map(([c, h]) => [c[0] + n[0] * h, c[1] + n[1] * h] as P2), at.map(([c, h]) => [c[0] - n[0] * h, c[1] - n[1] * h] as P2)];
}

/** The bat, seen from the side camera: its blade's outline and the edge between its face and its side. */
function blade(handle: V3, dir: V3, face: V3): { outline: P2[]; edge: P2[] | null } {
  const { along, face: f, across } = batFrame(dir, face);
  const toe = add(handle, mul(along, BAT.handsToToe));
  const at = (t: number, w: number, d: number): V3 => add(add(sub(toe, mul(along, BAT.blade * (1 - t))), mul(across, (w * BAT.width) / 2)), mul(f, (d * BAT.depth) / 2));
  // Along the blade: how wide it is there (shoulders to toe), as the shot-model figure's.
  const rows = [[0, 0.42], [0.04, 0.75], [0.09, 0.98], [0.14, 1], [0.985, 1], [1, 0.85]] as const;
  const corner = [[1, 0.42], [1, -0.4], [-1, 0.42], [-1, -0.4], [0.16, -1], [-0.16, -1]] as const;
  const outline = hull(rows.flatMap(([t, w]) => corner.map(([k, d]) => px(at(t, k * w, d)))));
  // The long edge of the hitting face nearer the camera, when it lies inside the outline: it shows
  // which way the face is turned.
  const k = at(0.5, 1, 0.42)[2] > at(0.5, -1, 0.42)[2] ? 1 : -1;
  const edge = [0.09, 0.985].map((t) => px(at(t, k * (t < 0.1 ? 0.98 : 1), 0.42)));
  const [e0, e1] = edge as [P2, P2];
  const L = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]) || 1;
  const off = outline.map((q) => ((q[0] - e0[0]) * (e1[1] - e0[1]) - (q[1] - e0[1]) * (e1[0] - e0[0])) / L);
  return { outline, edge: Math.max(...off) > 4 && Math.min(...off) < -4 ? edge : null };
}

const MID = (p: Part) => (p.a[2] + p.b[2]) / 2;

/** The steps that redraw one traced frame's bat, gloves and forearms, back to front. */
export function handSteps(f: HoldFrame): HandStep[] {
  const pose = { ...f.joints, bat_handle: f.handle, bat_toe: add(f.handle, mul(f.dir, BAT.handsToToe)), bat_face: f.face } as unknown as Pose;
  const parts = mannequinParts(pose);
  const of = (test: (k: string) => boolean) => parts.filter((p) => test(p.key));
  const shape = (p: Part): P2[] => (p.kind === "ball" ? disc(p.a, p.r) : p.kind === "ellipsoid" ? oval(p) : limb(p));
  const bat = blade(f.handle, f.dir, f.face);
  const handle = of((k) => k === "bat-handle")[0]!;

  type Group = { z: number; shapes: P2[][]; sleeve?: true; lines: string[] };
  const groups: Group[] = [];
  const outlined = (z: number, shapes: P2[][], lines: string[] = []) => groups.push({ z, shapes, lines });
  outlined(f.handle[2] + f.dir[2] * 0.27, [bat.outline], bat.edge ? [path(bat.edge, false)] : []);
  outlined(MID(handle), [limb(handle)]);
  for (const s of ["front", "back"] as const) {
    const arm = of((k) => k === `${s}-forearm`)[0]!;
    const [l, r] = sides(arm);
    groups.push({ z: MID(arm), shapes: [[...l, ...[...r].reverse()]], sleeve: true, lines: [path(l, false), path(r, false)] });
    outlined(MID(arm) + 0.002, [shape(of((k) => k === `${s}-cuff`)[0]!)]);
    const hand = of((k) => k === `${s}-palm` || k === `${s}-fist`);
    const z = Math.max(...hand.map(MID));
    outlined(z, hand.map(shape));
    // Each finger its own roll: the segments on the camera's side of the handle over the hand, the
    // others behind it.
    for (const key of [0, 1, 2, 3].map((i) => `${s}-finger-${i}-seg`).concat(`${s}-thumb-seg`)) {
      const segs = of((k) => k.startsWith(key));
      for (const near of [false, true]) {
        const these = segs.filter((p) => MID(p) > MID(handle) === near);
        if (these.length) outlined(near ? Math.max(z + 0.001, ...these.map(MID)) : Math.min(...these.map(MID)), these.map((p) => limb(p, 8)));
      }
    }
  }
  groups.sort((a, b) => a.z - b.z);
  // What a later shape covers whole is never seen: leave it out.
  const seen = groups.map((g, i) => {
    const over = groups.slice(i + 1).flatMap((h) => h.shapes);
    return { ...g, shapes: g.shapes.filter((q) => !over.some((o) => q.every((p) => inside(p, o)))) };
  }).filter((g) => g.shapes.length);
  const d = (g: Group) => g.shapes.map((q) => path(q)).join("");
  // First the traced bat, hands and sleeves are cleared (the page clears a margin round these too),
  // then each part is drawn over the ones behind it.
  const big = groups.filter((g) => !g.sleeve).flatMap((g) => g.shapes).filter((q) => extent(q) > 34);
  return [["e", big.map((q) => path(q)).join("")], ...seen.flatMap((g): HandStep[] => [[g.sleeve ? "f" : "o", d(g)], ...g.lines.map((l): HandStep => ["l", l])])];
}

const extent = (q: P2[]) => Math.max(Math.max(...q.map((p) => p[0])) - Math.min(...q.map((p) => p[0])), Math.max(...q.map((p) => p[1])) - Math.min(...q.map((p) => p[1])));
/** Whether a point is inside a convex outline, by more than a line's width. */
function inside(p: P2, o: P2[]): boolean {
  let sign = 0;
  for (let i = 0; i < o.length; i++) {
    const [a, b] = [o[i]!, o[(i + 1) % o.length]!];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-6) continue;
    const c = ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / L;
    if (Math.abs(c) < 3 || (sign && Math.sign(c) !== sign)) return false;
    sign = Math.sign(c);
  }
  return sign !== 0;
}
