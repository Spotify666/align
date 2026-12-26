"use client";

import type { CameraView } from "@/engine/types";
import { Pills } from "../common/pills";

type Choice = Extract<CameraView, "side_on" | "front_on" | "behind">;

const OPTIONS: Array<{ id: Choice; title: string }> = [
  { id: "side_on", title: "From the side" },
  { id: "front_on", title: "From the bowler's end" },
  { id: "behind", title: "From behind the batter" },
];
/** Where the phone stands on the plan, and which way it looks (degrees). */
const PHONE: Record<Choice, { x: number; y: number; turn: number }> = {
  side_on: { x: 34, y: 60, turn: 0 },
  front_on: { x: 106, y: 26, turn: -90 },
  behind: { x: 4, y: 26, turn: 90 },
};

/** The pitch from above, with the phone and what it sees. */
function Plan({ id }: { id: Choice }) {
  const p = PHONE[id];
  return (
    <svg viewBox="-4 6 118 62" className="h-[min(4rem,96px)] w-[min(7rem,168px)] shrink-0" aria-hidden>
      <rect x="18" y="17" width="74" height="18" rx="1.5" fill="var(--tint)" stroke="var(--line-strong)" />
      <path d="M23 22V30M87 22V30" stroke="var(--fg)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="34" cy="26" r="4" fill="var(--fg)" />
      <g transform={`translate(${p.x} ${p.y}) rotate(${p.turn})`}>
        <path d="M-1 -5L-9 -22H9L1 -5Z" fill="var(--brand)" opacity="0.25" />
        <rect x="-6" y="-4" width="12" height="8" rx="2" fill="var(--brand)" />
      </g>
    </svg>
  );
}

/** Where the clip was filmed from, when Aline couldn't tell or read it wrongly. */
export function ViewPicker({
  view,
  bowlerSide,
  suggested,
  onView,
  onBowlerSide,
  image,
  aspect,
}: {
  view: Choice;
  bowlerSide: "left" | "right";
  suggested: Choice | null;
  onView: (v: Choice) => void;
  onBowlerSide: (s: "left" | "right") => void;
  image?: string | null;
  aspect?: number;
}) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="display text-title sm:text-5xl">Where was the phone?</h1>
        <p className="mt-2 text-lg leading-snug text-fg-muted">It tells Aline which way is forward.</p>
      </div>
      {image && aspect && (
        <div className="stage mx-auto overflow-hidden rounded-2xl" style={{ aspectRatio: `${aspect}`, maxHeight: "34vh", maxWidth: `calc(34vh * ${aspect})` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image} alt="The batter at the start of the shot" className="h-full w-full object-contain" />
        </div>
      )}
      <fieldset>
        <legend className="sr-only">Where the phone was</legend>
        <div className="grid gap-2">
          {OPTIONS.map((o) => (
            <label key={o.id} className={`flex min-h-20 cursor-pointer items-center gap-4 rounded-2xl border px-4 py-2 big:flex-wrap big:justify-between big:gap-2 big:pb-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand ${view === o.id ? "border-fg" : "border-line hover:border-line-strong"}`}>
              <input type="radio" name="camera-position" className="sr-only" checked={view === o.id} onChange={() => onView(o.id)} />
              <Plan id={o.id} />
              <span className="min-w-0 flex-1 big:order-last big:basis-full">
                <span className="block font-medium">{o.title}</span>
                {suggested === o.id && <span className="block text-sm text-fg-muted">Aline&apos;s guess</span>}
              </span>
              <span aria-hidden className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 ${view === o.id ? "border-fg" : "border-line-strong"}`}>
                {view === o.id && <span className="h-3 w-3 rounded-full bg-fg" />}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {view === "side_on" ? (
        <Pills
          label="Which side is the bowler on?"
          options={[{ id: "left", label: "Left" }, { id: "right", label: "Right" }] as const}
          value={bowlerSide}
          onChange={onBowlerSide}
          columns={2}
        />
      ) : (
        <p className="text-sm text-fg-muted">Fewer things can be measured from here. The side gives the most complete report.</p>
      )}
    </div>
  );
}
