"use client";

import { useState } from "react";
import { Pills } from "@/components/common/pills";

type View = "side" | "end";

/** What each camera position asks for, in order. Also read by the line-up screen. */
export const CAMERA_STEPS: Record<View, { title: string; steps: string[]; alt: string }> = {
  side: {
    title: "From the side",
    alt: "Plan of the pitch. The phone is square of the batter, level with the crease, 6 to 8 metres away on the off side.",
    steps: [
      "Stand level with the batting crease, 6 to 8 metres away.",
      "Turn the phone on its side, at hip height, and keep it still.",
      "Keep the whole batter, the stumps and the bounce in the picture.",
    ],
  },
  end: {
    title: "From the bowler's end",
    alt: "Plan of the pitch. The phone is straight behind the bowler's stumps, in line with middle stump.",
    steps: [
      "Stand straight behind the bowler's stumps, the phone upright at chest height.",
      "Zoom in until the batter fills half the height of the picture.",
      "Keep the phone still, with the whole batter and the stumps in the picture.",
    ],
  },
};

// The plan is to scale: 1 unit = 10 cm. A pitch is 20.12 m between the stumps and 3.05 m wide;
// the batting crease is 1.22 m in front of the stumps.
const CY = 34; // centre line of the pitch
const BAT = 30; // the batter's stumps
const BOWL = BAT + 201.2;
const CREASE = BAT + 12.2;

/**
 * Where to put the phone, on a plan of the pitch drawn to scale: the two camera positions
 * Aline reads (side-on and straight down the pitch), what each must keep in the picture, and
 * where not to film from. Static guidance: nothing here uses the camera or the phone's sensors.
 */
export function PitchGuide() {
  const [view, setView] = useState<View>("side");
  const g = CAMERA_STEPS[view];
  const cam = view === "side" ? { x: CREASE, y: CY + 70 } : { x: BOWL + 24, y: CY };
  const zone = view === "side" ? { x: CREASE - 15, y: CY + 60, w: 30, h: 20 } : { x: BOWL + 14, y: CY - 8, w: 22, h: 16 };
  // What the phone must see: side-on, from the stumps to the bounce; from the end, the batter.
  const sight = view === "side" ? [[BAT - 6, CY], [CREASE + 75, CY]] : [[CREASE + 4, CY - 13], [CREASE + 4, CY + 13]];

  return (
    <figure>
      <Pills
        label={<span className="sr-only">Camera position</span>}
        options={(["side", "end"] as const).map((v) => ({ id: v, label: CAMERA_STEPS[v].title }))}
        value={view}
        onChange={setView}
      />
      <svg viewBox="0 0 280 126" className="mt-4 w-full" role="img" aria-label={g.alt}>
        <Pitch />
        {/* Roughly where a good-length ball bounces. */}
        <ellipse cx={CREASE + 55} cy={CY} rx="20" ry="9" fill="none" stroke="var(--fg-subtle)" strokeWidth="0.6" strokeDasharray="2 2" />
        {/* Where to stand, the phone, and what it must see. */}
        <rect x={zone.x} y={zone.y} width={zone.w} height={zone.h} rx="2" fill="var(--brand-soft)" stroke="var(--brand)" strokeWidth="0.8" />
        {sight.map(([x, y], i) => (
          <line key={i} x1={cam.x} y1={cam.y} x2={x} y2={y} stroke="var(--brand)" strokeWidth="0.7" strokeDasharray="2.5 2.5" />
        ))}
        <rect x={cam.x - 4.5} y={cam.y - 2.8} width="9" height="5.6" rx="1.2" fill="var(--brand)" />
        <text x={view === "side" ? cam.x + 20 : BOWL + 12} y={view === "side" ? cam.y + 3.5 : cam.y + 32} textAnchor={view === "side" ? "start" : "end"} fontSize="10.5" fontWeight="600" fill="var(--fg)">
          {view === "side" ? "Your phone, 6 to 8 m away" : "Your phone, behind the stumps"}
        </text>
      </svg>
      <figcaption>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-fg-muted">
          {g.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}

/** The pitch from above, its creases and both sets of stumps, the batter and the bowler. */
function Pitch() {
  return (
    <>
      <rect x={BAT - 12} y={CY - 15.25} width={BOWL - BAT + 24} height="30.5" fill="var(--tint)" stroke="var(--line-strong)" strokeWidth="0.6" />
      {[CREASE, BOWL - 12.2].map((x) => (
        <line key={x} x1={x} y1={CY - 15.25} x2={x} y2={CY + 15.25} stroke="var(--fg-subtle)" strokeWidth="0.6" />
      ))}
      {[BAT, BOWL].map((x) => (
        <line key={x} x1={x} y1={CY - 1.2} x2={x} y2={CY + 1.2} stroke="var(--fg)" strokeWidth="1.6" />
      ))}
      <circle cx={CREASE - 3} cy={CY} r="3.2" fill="var(--fg)" />
      <text x={CREASE - 3} y={CY - 20} textAnchor="middle" fontSize="10.5" fill="var(--fg-muted)">Batter</text>
      <text x={BOWL} y={CY - 20} textAnchor="middle" fontSize="10.5" fill="var(--fg-muted)">Bowler</text>
    </>
  );
}

/**
 * The same plan with both phones on it, for filming one ball from two angles at once: one
 * square of the crease, one straight behind the bowler's stumps. To scale.
 */
export function DualPlan() {
  const side = { x: CREASE, y: CY + 70 };
  const end = { x: BOWL + 24, y: CY };
  return (
    <svg
      viewBox="0 0 280 126"
      className="w-full"
      role="img"
      aria-label="Plan of the pitch with two phones: one square of the batter, level with the crease, 6 to 8 metres away; one straight behind the bowler's stumps."
    >
      <Pitch />
      {[side, end].map((c, i) => (
        <g key={i}>
          <line x1={c.x} y1={c.y} x2={CREASE - 3} y2={CY} stroke="var(--brand)" strokeWidth="0.7" strokeDasharray="2.5 2.5" />
          <rect x={c.x - 4.5} y={c.y - 2.8} width="9" height="5.6" rx="1.2" fill="var(--brand)" />
        </g>
      ))}
      <text x={side.x + 10} y={side.y + 3.5} fontSize="10.5" fontWeight="600" fill="var(--fg)">Side phone, 6 to 8 m away</text>
      <text x={BOWL + 36} y={end.y + 32} textAnchor="end" fontSize="10.5" fontWeight="600" fill="var(--fg)">Front phone</text>
    </svg>
  );
}
