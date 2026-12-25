"use client";
// The lesson in pictures: each graded check as one drawing, what to fix first. The batter is
// drawn as tracked in this shot (points and bones, only what was seen), the textbook position
// sits behind as a dashed outline, and the one thing the check is about is drawn in the accent,
// with a plain sentence or two underneath. Still pictures: nothing here moves.

import { Hold } from "@/components/common/hold";
import { useMemo } from "react";
import type { AnalysisPayload, CaptureObservation, Metric } from "@/engine/types";
import { coachingFor } from "@/engine/coaching";
import { plainReading } from "@/engine/plain";
import { friendlyRange, friendlyValue, type ReadingLevel } from "@/engine/summary";
import { generate } from "@/engine/fixtures/generate";
import { FIXTURE_SPECS } from "@/engine/fixtures";
import { ffdScript } from "@/engine/fixtures/index";
import { frameOf, Mark } from "../report/checks";
import { alignAt, figurePose, GhostFigure, INK, LandmarkFigure, mid, PAPER, posePoints, type FigurePose, type GhostPart, type Pt } from "./figure";

const ORDER = ["line_head", "line_shoulder", "line_knee", "front_knee_flexion", "foot_spread", "stride_length", "trunk_inclination", "weight_forward", "hands_ahead_of_knee", "back_knee_extension"];

/** The part of the textbook outline each picture compares against. */
const GHOST: Record<string, GhostPart[]> = {
  front_knee_flexion: ["front_leg"],
  back_knee_extension: ["back_leg"],
  line_head: ["head"],
  line_shoulder: ["trunk"],
  line_knee: ["front_leg"],
  foot_spread: ["stride"],
  stride_length: ["stride"],
  trunk_inclination: ["trunk", "head"],
  hands_ahead_of_knee: ["hands"],
  weight_forward: [],
};

const textbookCache: Partial<Record<"right" | "left", FigurePose | null>> = {};
/** The textbook defence at contact, from the same generator the engine is validated on. */
function textbook(hand: "right" | "left"): FigurePose | null {
  if (!(hand in textbookCache)) {
    const spec = FIXTURE_SPECS.find((s) => s.key === "valid_ffd")!.options;
    const o = generate({ ...spec, script: ffdScript(), photoAtContact: true, withBall: false, handedness: hand, id: `textbook_${hand}` } as never);
    textbookCache[hand] = figurePose(o.body[0]!, o.media.width / o.media.height, hand);
  }
  return textbookCache[hand] ?? null;
}

const graded = (p: AnalysisPayload) => ORDER.map((id) => p.metrics.find((m) => m.id === id)).filter((m): m is Metric => !!m && m.inRange !== null && m.value !== null);
const seenFromSide = (p: AnalysisPayload) => p.camera_view !== "front_on" && p.camera_view !== "behind";
/** Drawn for a shot seen from the side, with at least one check graded. */
export const hasLesson = (p: AnalysisPayload) => seenFromSide(p) && graded(p).length > 0;

export function Lesson({ payload: p, obs, level = "plain" }: { payload: AnalysisPayload; obs: CaptureObservation; level?: ReadingLevel }) {
  const hand = p.handedness ?? obs.athlete.handedness;
  const aspect = obs.media.width / obs.media.height;
  const pictures = useMemo(() => {
    if (!hasLesson(p)) return [];
    const fallback = p.position_check?.frame ?? p.events.find((e) => e.type === "contact")?.frame ?? 0;
    return graded(p)
      .map((m) => {
        const body = obs.body[frameOf(m) ?? fallback] ?? obs.body[fallback];
        const pose = body ? figurePose(body, aspect, hand) : null;
        return pose ? { m, pose } : null;
      })
      .filter((x): x is { m: Metric; pose: FigurePose } => !!x)
      .sort((a, b) => Number(a.m.inRange) - Number(b.m.inRange));
  }, [p, obs, aspect, hand]);
  const ghost = useMemo(() => textbook(hand), [hand]);
  if (!pictures.length) return null;

  return (
    <div className="space-y-4">
      <p className="text-fg-muted">
        <Hold
          more={
            <p>
              You, as Aline tracked you in your {p.mode === "posture_screen" ? "photo" : "clip"}: solid where it was sure, dotted where it was unsure; what it didn&apos;t see isn&apos;t drawn. The
              dashed outline is where the textbook defence puts it.
            </p>
          }
        >
          You, as tracked. Dashed: the textbook
        </Hold>
      </p>
      <ol tabIndex={0} aria-label="The lesson, picture by picture" className="relative -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-3 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3">
        {pictures.map(({ m, pose }) => (
          <li key={m.id} className="w-[86%] shrink-0 snap-center sm:w-auto">
            <Picture m={m} pose={pose} ghost={ghost} numbers={level !== "simple"} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function Picture({ m, pose, ghost, numbers }: { m: Metric; pose: FigurePose; ghost: FigurePose | null; numbers: boolean }) {
  const ok = m.inRange === true;
  const entry = coachingFor(m.id);
  const side = m.range && m.value !== null ? (m.value < m.range.lo ? "low" : "high") : null;
  const cue = !ok && side && entry ? entry[side].cue : null;
  const g = ghost ? alignAt(ghost, pose.fa) : null;
  // Frame the figure, the outline and room for labels.
  const pts = posePoints(pose).concat(g && (GHOST[m.id] ?? []).length ? posePoints(g) : []);
  // Labels sit mostly on the bowler's side (right): leave more room there.
  const x0 = Math.min(...pts.map((q) => q[0])) - 16;
  const x1 = Math.max(...pts.map((q) => q[0])) + 30;
  const y0 = Math.min(...pts.map((q) => q[1])) - 22;
  const y1 = 116;
  return (
    <article className="panel h-full overflow-hidden">
      <div className="flex items-center gap-3 px-4 pt-4">
        <Mark ok={m.inRange} />
        <h4 className="text-lg font-semibold leading-snug">{plainReading(m)}</h4>
      </div>
      <svg viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`} className="mt-3 block w-full" role="img" aria-label={numbers ? `${m.name}: ${friendlyValue(m)}` : m.name}>
        <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill={PAPER} />
        <LandmarkFigure p={pose} />
        {g && <GhostFigure p={g} parts={GHOST[m.id] ?? []} />}
        <Annotation m={m} p={pose} />
      </svg>
      <div className="space-y-2 px-4 pb-5 pt-3">
        {numbers && (
          <p>
            {friendlyValue(m)}
            {m.range && <span className="text-fg-muted">. Aim for {friendlyRange(m)}.</span>}
          </p>
        )}
        {cue && <p className="font-semibold">Try: “{cue}”</p>}
        <p className="text-fg-muted">
          <Hold more={<p>{m.relevance}</p>}>Why it matters</Hold>
        </p>
      </div>
    </article>
  );
}

/* ---------- annotations: what each check is about, in the accent ---------- */

/** What this picture is about. */
const LOOK = "var(--brand)";

/** A line over a thin paper halo, so it reads across the figure too. */
function Draw({ d, color, w = 1.4, dash }: { d: string; color: string; w?: number; dash?: string }) {
  return (
    <g fill="none" strokeLinecap="round">
      <path d={d} stroke={PAPER} strokeWidth={w + 1.6} />
      <path d={d} stroke={color} strokeWidth={w} strokeDasharray={dash} />
    </g>
  );
}

function Label({ at, text, color = INK, anchor = "middle" }: { at: Pt; text: string; color?: string; anchor?: "start" | "middle" | "end" }) {
  return (
    <text
      x={at[0]}
      y={at[1]}
      textAnchor={anchor}
      fill={color}
      fontSize={7.5}
      fontWeight={700}
      style={{ paintOrder: "stroke", stroke: PAPER, strokeWidth: 2.2, strokeLinejoin: "round" }}
    >
      {text}
    </text>
  );
}

function Zone({ x0, x1, y0, y1 }: { x0: number; x1: number; y0: number; y1: number }) {
  return <rect x={Math.min(x0, x1)} y={y0} width={Math.abs(x1 - x0)} height={y1 - y0} rx={1.5} fill="none" stroke={INK} strokeWidth={0.6} strokeDasharray="1.4 1.2" />;
}

const Dot = ({ at }: { at: Pt }) => <circle cx={at[0]} cy={at[1]} r={2.3} fill={LOOK} stroke={PAPER} strokeWidth={0.8} />;

const arc = (c: Pt, a: Pt, b: Pt, r: number) => {
  const ta = Math.atan2(a[1] - c[1], a[0] - c[0]);
  const tb = Math.atan2(b[1] - c[1], b[0] - c[0]);
  let d = tb - ta;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const p0: Pt = [c[0] + r * Math.cos(ta), c[1] + r * Math.sin(ta)];
  const p1: Pt = [c[0] + r * Math.cos(tb), c[1] + r * Math.sin(tb)];
  return { d: `M${p0[0].toFixed(2)} ${p0[1].toFixed(2)} A ${r} ${r} 0 0 ${d > 0 ? 1 : 0} ${p1[0].toFixed(2)} ${p1[1].toFixed(2)}`, mid: [c[0] + (r + 7) * Math.cos(ta + d / 2), c[1] + (r + 7) * Math.sin(ta + d / 2)] as Pt };
};
const seg = (a: Pt, b: Pt) => `M${a[0].toFixed(2)} ${a[1].toFixed(2)} L${b[0].toFixed(2)} ${b[1].toFixed(2)}`;

function Annotation({ m, p }: { m: Metric; p: FigurePose }) {
  const color = LOOK;
  const v = m.value!;
  const r = m.range;
  switch (m.id) {
    case "front_knee_flexion":
    case "back_knee_extension": {
      const front = m.id === "front_knee_flexion";
      const [h, k, a] = front ? [p.fh, p.fk, p.fa] : [p.bh, p.bk, p.ba];
      const ar = arc(k, h, a, 7);
      // A near-straight leg: no arc to draw, just the line of the leg.
      const straight = v > 172;
      return (
        <g>
          <Draw d={`${seg(h, k)} ${seg(k, a)}`} color={color} w={2} />
          {!straight && <Draw d={ar.d} color={color} w={1.6} />}
          <Label at={straight ? [k[0] - 9, k[1] - 3] : [ar.mid[0], ar.mid[1] + 2]} text={`${Math.round(v)}°`} color={color} />
        </g>
      );
    }
    case "line_head":
    case "line_shoulder":
    case "line_knee": {
      // The line rises from the front ankle; the part should sit on it (inside the band).
      const part = m.id === "line_head" ? p.head : m.id === "line_shoulder" ? p.fs : p.fk;
      const top = p.head[1] - 10;
      const word = m.id === "line_head" ? "head" : m.id === "line_shoulder" ? "front shoulder" : "front knee";
      const off = (part[0] - p.fa[0]) / 100;
      return (
        <g>
          {r && <Zone x0={p.fa[0] + r.lo * 100} x1={p.fa[0] + r.hi * 100} y0={part[1] - 5} y1={part[1] + 5} />}
          <Draw d={seg([p.fa[0], top], [p.fa[0], 103])} color={INK} w={1.1} dash="2.2 1.8" />
          <Draw d={seg([p.fa[0], part[1]], [part[0], part[1]])} color={color} w={1.7} />
          <Dot at={part} />
          <Label at={[p.fa[0], top - 2]} text="the line" />
          <Label at={[part[0] + (off >= 0 ? 4 : -4), part[1] - 7]} text={Math.abs(off) < 0.01 ? `${word} on it` : `${word} ${off > 0 ? "ahead" : "behind"}`} color={color} anchor={off >= 0 ? "start" : "end"} />
        </g>
      );
    }
    case "foot_spread":
    case "stride_length": {
      const y = 106;
      const from = m.id === "stride_length" ? p.fa[0] - v * 100 : p.ba[0];
      return (
        <g>
          {r && <Zone x0={from + r.lo * 100} x1={from + r.hi * 100} y0={y - 3} y1={y + 3} />}
          <Draw d={`M${from} ${y - 3} L${from} ${y + 3} M${from} ${y} L${p.fa[0]} ${y} M${p.fa[0]} ${y - 3} L${p.fa[0]} ${y + 3}`} color={color} w={1.6} />
          <Label at={[(from + p.fa[0]) / 2, y - 5]} text={`${Math.round(v * 100)}% of height`} color={color} />
        </g>
      );
    }
    case "trunk_inclination": {
      const hip = mid(p.fh, p.bh);
      const sh = mid(p.fs, p.bs);
      const up: Pt = [hip[0], hip[1] - 32];
      const ar = arc(hip, up, sh, 13);
      return (
        <g>
          <Draw d={seg(hip, up)} color={INK} w={1} dash="2 1.8" />
          <Draw d={seg(hip, [hip[0] + (sh[0] - hip[0]) * 1.3, hip[1] + (sh[1] - hip[1]) * 1.3])} color={color} w={1.8} />
          <Draw d={ar.d} color={color} w={1.5} />
          <Label at={[ar.mid[0] + 2, ar.mid[1]]} text={`${Math.round(v)}°`} color={color} />
        </g>
      );
    }
    case "weight_forward": {
      const y = 106;
      const span = p.fa[0] - p.ba[0];
      const at = p.ba[0] + span * v;
      const com: Pt = [0.6 * (p.fh[0] + p.bh[0]) / 2 + 0.4 * (p.fs[0] + p.bs[0]) / 2, 0.6 * (p.fh[1] + p.bh[1]) / 2 + 0.4 * (p.fs[1] + p.bs[1]) / 2];
      return (
        <g>
          {r && <Zone x0={p.ba[0] + span * r.lo} x1={p.ba[0] + span * r.hi} y0={y - 2.5} y1={y + 2.5} />}
          <Draw d={seg([p.ba[0], y], [p.fa[0], y])} color={INK} w={1} />
          <Draw d={seg([at, com[1]], [at, y])} color={color} w={1.3} dash="2 1.6" />
          <Dot at={[at, com[1]]} />
          {/* Feet close together in the picture: set the two labels either side of the middle. */}
          {Math.abs(span) < 34 ? (
            <>
              <Label at={[(p.ba[0] + p.fa[0]) / 2 - 2, y + 6]} text="back foot" anchor="end" />
              <Label at={[(p.ba[0] + p.fa[0]) / 2 + 2, y + 6]} text="front foot" anchor="start" />
            </>
          ) : (
            <>
              <Label at={[p.ba[0], y + 6]} text="back foot" />
              <Label at={[p.fa[0], y + 6]} text="front foot" />
            </>
          )}
          <Label at={[at, y - 4]} text={`${Math.round(v * 100)}%`} color={color} />
        </g>
      );
    }
    case "hands_ahead_of_knee": {
      const hands = mid(p.fw, p.bw);
      return (
        <g>
          {r && <Zone x0={p.fk[0] + r.lo * 100} x1={p.fk[0] + r.hi * 100} y0={hands[1] - 6} y1={p.fk[1]} />}
          <Draw d={seg([p.fk[0], p.fk[1]], [p.fk[0], hands[1] - 6])} color={INK} w={1} dash="2 1.8" />
          <Draw d={seg([p.fk[0], hands[1]], hands)} color={color} w={1.7} />
          <Label at={[hands[0], hands[1] - 7]} text={v >= 0 ? "hands ahead" : "hands back"} color={color} />
        </g>
      );
    }
    default:
      return null;
  }
}
