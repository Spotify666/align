"use client";
// The batter a shot model is placed on (/models/edit). One projection serves every view: the
// camera sits on the batter's off side (Side), at the bowler's end (Front), or anywhere between
// (3D, turned by dragging the background). A joint is dragged in the plane of the picture, so
// from the side it moves along the pitch and up, from the front across and up; the bones keep
// their lengths (dragHandle). A left-hander is drawn as a left-hander, seen from their own off
// side: nothing is mirrored from a right-hander's picture.
//
// Under the joints stands the batter every screen draws (batter-view.tsx), of the age group of whoever
// is placing them. Until he has arrived, and where a device can't draw him, the bones between
// the joints are shown. Drawn on demand: nothing moves unless the person moves it, so nothing is drawn
// off-screen, when idle or under reduced motion.

import dynamic from "next/dynamic";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { BONES, HANDLE_LABEL, chestOf, handlePoint, handlesOf, pelvisOf, type Handle, type Pose, type V3 } from "@/engine/pose-model";
import type { Handedness } from "@/engine/types";
import { drawnAs, type AgeView } from "@/lib/age-view";
import { cameraFor, toScreen } from "@/lib/motion/view";
import { loadProfile } from "@/lib/store";

const BatterView = dynamic(() => import("./batter-view").then((m) => m.BatterView), { ssr: false });
const noSubscribe = () => () => {};

export interface View {
  /** Degrees round the batter from their off side toward the bowler's end: 0 = side-on, 90 = front-on. */
  yaw: number;
  /** Degrees the camera is raised. */
  pitch: number;
}
export const VIEWS = { side: { yaw: 0, pitch: 0 }, front: { yaw: 90, pitch: 0 }, round: { yaw: 38, pitch: 16 } } as const;

const W = 360;
const HGT = 430;
const SCALE = 330; // viewBox units per body height
const GROUND_Y = 392;
const rad = (d: number) => (d * Math.PI) / 180;

export function PoseCanvas({
  pose, side, view, centre, selected, onSelect, onDrag, onDragEnd, onOrbit, ghost, label,
}: {
  pose: Pose;
  side: Handedness;
  view: View;
  /** The point (forward, across) kept in the middle of the picture. */
  centre: readonly [number, number];
  selected: Handle | null;
  onSelect: (h: Handle | null) => void;
  onDrag: (h: Handle, target: V3) => void;
  onDragEnd: () => void;
  /** Present when the picture may be turned (a model placed from both angles). */
  onOrbit?: (next: View) => void;
  /** Another moment, shown faintly behind for reference. */
  ghost?: Pose | null;
  label: string;
}) {
  const [drawn, setDrawn] = useState(false);
  const who = useSyncExternalStore(noSubscribe, () => drawnAs(loadProfile().ageBand), () => "adult" as AgeView);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ kind: "joint"; handle: Handle; from: V3; x: number; y: number } | { kind: "orbit"; view: View; x: number; y: number } | null>(null);
  const flip = side === "right" ? 1 : -1;
  const camera = useMemo(() => cameraFor({ W, H: HGT, scale: SCALE, groundY: GROUND_Y, ...view, centre, flip }), [view, centre, flip]);
  const project = (p: V3) => {
    const [x, y] = toScreen(camera, p);
    return { x, y, d: (p[0] - centre[0]) * camera.toward[0] + p[1] * camera.toward[1] + (p[2] - centre[1]) * camera.toward[2] };
  };
  const unitsPerPx = () => (svg.current ? W / svg.current.getBoundingClientRect().width : 1);

  const start = (e: React.PointerEvent, handle: Handle) => {
    e.stopPropagation();
    svg.current?.setPointerCapture(e.pointerId);
    drag.current = { kind: "joint", handle, from: handlePoint(pose, handle), x: e.clientX, y: e.clientY };
    onSelect(handle);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const k = unitsPerPx();
    const dx = (e.clientX - d.x) * k;
    const dy = (e.clientY - d.y) * k;
    if (d.kind === "joint") {
      const r = (flip * dx) / SCALE;
      const u = -dy / SCALE;
      const { right, up } = camera;
      onDrag(d.handle, [d.from[0] + right[0] * r + up[0] * u, d.from[1] + right[1] * r + up[1] * u, d.from[2] + right[2] * r + up[2] * u]);
    } else if (onOrbit) {
      onOrbit({ yaw: Math.round(d.view.yaw - flip * dx * 0.5), pitch: Math.min(70, Math.max(0, Math.round(d.view.pitch + dy * 0.35))) });
    }
  };
  const end = (e: React.PointerEvent) => {
    if (drag.current?.kind === "joint") onDragEnd();
    drag.current = null;
    svg.current?.releasePointerCapture?.(e.pointerId);
  };

  const handles = handlesOf(pose);
  const pts = Object.fromEntries(handles.map((h) => [h, project(handlePoint(pose, h))])) as Record<Handle, { x: number; y: number; d: number }>;
  const sideOn = Math.abs(Math.sin(rad(view.yaw))) < 0.2 && view.pitch < 8;
  const frontOn = Math.abs(Math.cos(rad(view.yaw))) < 0.2 && view.pitch < 8;
  const toe = pts.front_foot;
  // The ground under the figure: a few lines along and across the pitch, so a turned picture reads as a floor.
  const floor: Array<[V3, V3]> = [];
  for (const a of [-0.3, 0, 0.3]) floor.push([[centre[0] - 0.75, 0, centre[1] + a], [centre[0] + 0.75, 0, centre[1] + a]]);
  for (const f of [-0.6, -0.3, 0, 0.3, 0.6]) floor.push([[centre[0] + f, 0, centre[1] - 0.3], [centre[0] + f, 0, centre[1] + 0.3]]);
  const bowlerRight = flip * camera.right[0] > 0;
  const offRight = flip * camera.right[2] > 0;
  const ghostPts = ghost ? (Object.fromEntries(Object.entries(ghost).map(([k, v]) => [k, project(v)])) as Record<string, { x: number; y: number }>) : null;

  const box = `0 0 ${W} ${HGT}`;

  return (
    <div className="relative">
    <svg viewBox={box} className="absolute inset-0 h-full w-full" aria-hidden>
      {floor.map(([a, b], i) => {
        const p = project(a);
        const q = project(b);
        return <line key={i} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="var(--line)" strokeWidth={1} />;
      })}
      {(sideOn || frontOn) && <line x1={8} y1={GROUND_Y} x2={W - 8} y2={GROUND_Y} stroke="var(--line-strong)" strokeWidth={1.5} />}
      {ghostPts && (
        <g opacity={0.35}>
          {BONES.map(([a, b]) => (
            <line key={`${a}-${b}`} x1={ghostPts[a]!.x} y1={ghostPts[a]!.y} x2={ghostPts[b]!.x} y2={ghostPts[b]!.y} stroke="var(--fg-subtle)" strokeWidth={1.5} strokeDasharray="3 4" />
          ))}
        </g>
      )}
    </svg>
    <BatterView pose={pose} camera={camera} who={who} selected={selected} onReady={setDrawn} />
    <svg
      ref={svg}
      viewBox={box}
      role="group"
      aria-label={label}
      className="relative block h-auto max-h-[62vh] w-full touch-none select-none"
      onPointerDown={(e) => {
        if (!onOrbit) return onSelect(null);
        svg.current?.setPointerCapture(e.pointerId);
        drag.current = { kind: "orbit", view, x: e.clientX, y: e.clientY };
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      {/* The line: straight up from the front toe, as Aline reads it from the side. */}
      {sideOn && <line x1={toe.x} y1={GROUND_Y} x2={toe.x} y2={24} stroke="var(--brand)" strokeWidth={1.5} strokeDasharray="5 5" />}
      {sideOn && (
        <text x={bowlerRight ? W - 10 : 10} y={GROUND_Y + 22} textAnchor={bowlerRight ? "end" : "start"} fontSize={11} fill="var(--fg-subtle)">
          {bowlerRight ? "to the bowler →" : "← to the bowler"}
        </text>
      )}
      {frontOn && (
        <text x={offRight ? W - 10 : 10} y={GROUND_Y + 22} textAnchor={offRight ? "end" : "start"} fontSize={11} fill="var(--fg-subtle)">
          {offRight ? "off side →" : "← off side"}
        </text>
      )}

      {!drawn && (
        <g aria-hidden stroke="var(--fg)" strokeLinecap="round" strokeOpacity={0.7}>
          {BONES.map(([a, b]) => (
            <line key={`${a}-${b}`} x1={pts[a].x} y1={pts[a].y} x2={pts[b].x} y2={pts[b].y} strokeWidth={2} />
          ))}
          <line x1={project(pelvisOf(pose)).x} y1={project(pelvisOf(pose)).y} x2={project(chestOf(pose)).x} y2={project(chestOf(pose)).y} strokeWidth={2} />
          <line x1={project(chestOf(pose)).x} y1={project(chestOf(pose)).y} x2={pts.head.x} y2={pts.head.y} strokeWidth={2} />
          {pose.bat_handle && pose.bat_toe && (
            <line x1={project(pose.bat_handle).x} y1={project(pose.bat_handle).y} x2={project(pose.bat_toe).x} y2={project(pose.bat_toe).y} strokeWidth={5} />
          )}
        </g>
      )}

      {/* Handles: the far ones first, so a near joint is the one a finger finds. */}
      {[...handles].sort((a, b) => pts[a].d - pts[b].d).map((h) => {
        const p = pts[h];
        const on = selected === h;
        const centreHandle = h === "pelvis" || h === "chest";
        return (
          <g key={h} role="button" aria-label={HANDLE_LABEL[h]} aria-pressed={on} tabIndex={-1} onPointerDown={(e) => start(e, h)} style={{ cursor: "grab", outline: "none" }}>
            <circle cx={p.x} cy={p.y} r={20} fill="transparent" />
            {centreHandle ? (
              <rect x={p.x - (on ? 6 : 4.5)} y={p.y - (on ? 6 : 4.5)} width={on ? 12 : 9} height={on ? 12 : 9} rx={2} transform={`rotate(45 ${p.x} ${p.y})`} fill="var(--bg)" stroke={on ? "var(--brand)" : "var(--fg)"} strokeWidth={on ? 3 : 1.6} />
            ) : (
              <circle cx={p.x} cy={p.y} r={on ? 7 : h === "bat_toe" ? 5 : 4} fill="var(--bg)" stroke={on ? "var(--brand)" : "var(--fg)"} strokeWidth={on ? 3 : 1.6} />
            )}
          </g>
        );
      })}
    </svg>
    </div>
  );
}
