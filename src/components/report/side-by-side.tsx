"use client";
// Two shots side by side at the same moments of the shot (backlift, foot down, contact), each
// placed by its own clip's events: the batter's shot beside their own earlier attempt, or beside
// the textbook defence Aline's test generator makes. Drawn only from tracked points (the
// lesson's rule: what wasn't seen isn't drawn), each figure framed on its own feet and height
// and both at one scale, so a difference in shape is a difference in the movement.

import { Hold } from "@/components/common/hold";
import { Pills } from "@/components/common/pills";
import { useMemo, useState } from "react";
import { analyze } from "@/engine/analyze";
import { generate } from "@/engine/fixtures/generate";
import { FIXTURE_SPECS } from "@/engine/fixtures";
import { ffdScript } from "@/engine/fixtures/index";
import type { AnalysisPayload, CaptureObservation, ImgPoint } from "@/engine/types";
import { figurePose, LandmarkFigure, posePoints, PAPER, INK, type FigurePose } from "@/components/lesson/figure";
import { momentsOf } from "./moments";

export interface SideShot {
  obs: CaptureObservation;
  payload: AnalysisPayload;
  label: string;
}

type Hand = "right" | "left";
const textbookCache: Partial<Record<Hand, SideShot>> = {};

/** The textbook defence, played by the test generator for a batter of this hand (drawn for that hand, not mirrored). */
function textbookShot(hand: Hand): SideShot {
  const hit = textbookCache[hand];
  if (hit) return hit;
  const spec = FIXTURE_SPECS.find((s) => s.key === "valid_ffd")!.options;
  const obs = generate({ ...spec, script: ffdScript(), handedness: hand, id: `textbook_video_${hand}` } as never) as CaptureObservation;
  const shot = { obs, payload: analyze(obs, { analysisId: obs.id, createdAt: "2026-01-01T00:00:00.000Z" }), label: "Textbook defence" };
  textbookCache[hand] = shot;
  return shot;
}

function poseAt(s: SideShot, frame: number): FigurePose | null {
  const body = s.obs.body[frame];
  if (!body) return null;
  const hand: Hand = s.payload.handedness ?? s.obs.athlete.handedness;
  const bat: [ImgPoint | undefined, ImgPoint | undefined] = s.obs.bat.source === "none" ? [undefined, undefined] : [s.obs.bat.handle[frame], s.obs.bat.toe[frame]];
  return figurePose(body, s.obs.media.width / s.obs.media.height, hand, bat);
}

interface Pair {
  name: string;
  you: FigurePose | null;
  them: FigurePose | null;
}

function pairsOf(you: SideShot, them: SideShot): Pair[] {
  const a = momentsOf(you.payload, you.obs);
  const b = momentsOf(them.payload, them.obs);
  return a.map((m) => {
    const o = b.find((x) => x.name === m.name);
    return { name: m.name, you: poseAt(you, m.frame), them: o ? poseAt(them, o.frame) : null };
  });
}

/** Side-on and confirmed: the shots a side-by-side can be drawn for. */
export const sideOnFrontFoot = (p: AnalysisPayload) =>
  p.analysis_status === "valid" && p.mode !== "posture_screen" && (p.requested_shot ?? "front_foot_defence") === "front_foot_defence" && p.camera_view !== "front_on" && p.camera_view !== "behind";

export function SideBySide({ you, previous }: { you: SideShot; previous: SideShot | null }) {
  const hand: Hand = you.payload.handedness ?? you.obs.athlete.handedness;
  const [with_, setWith] = useState<"previous" | "textbook">(previous ? "previous" : "textbook");
  const them = useMemo(() => (with_ === "previous" && previous ? previous : textbookShot(hand)), [with_, previous, hand]);
  const pairs = useMemo(() => pairsOf(you, them), [you, them]);
  const generated = them !== previous;

  return (
    <section aria-labelledby="sbs-h" className="space-y-5">
      <header>
        <h3 id="sbs-h" className="display text-2xl sm:text-3xl">Side by side</h3>
        <p className="text-fg-muted">
          <Hold
            more={
              <p>
                The same moments of the shot, found in each clip on its own. Solid where Aline was sure, dotted where it was unsure; what it didn&apos;t see
                isn&apos;t drawn.
              </p>
            }
          >
            The same three moments of both
          </Hold>
        </p>
      </header>
      {previous && (
        <div className="max-w-md">
          <Pills
            label="Compare with"
            options={[
              { id: "previous", label: "Your last attempt" },
              { id: "textbook", label: "The textbook" },
            ]}
            value={with_}
            onChange={setWith}
            columns={2}
          />
        </div>
      )}
      <ol className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {pairs.map((p) => (
          <li key={p.name}>
            <p className="mb-1.5 font-medium">{p.name}</p>
            <PairFigure pair={p} themLabel={generated ? "Textbook" : "Last attempt"} />
          </li>
        ))}
      </ol>
      <p className="text-sm text-fg-muted">
        {generated ? `Illustration: the textbook, drawn for a ${hand}-handed batter by Aline's test generator. Not a real player.` : `${previous!.label}. Both were confirmed, and filmed the same way.`}
      </p>
    </section>
  );
}

function PairFigure({ pair, themLabel }: { pair: Pair; themLabel: string }) {
  // One scale for both figures: the union of their points, each in its own half.
  const pts = [...(pair.you ? posePoints(pair.you) : []), ...(pair.them ? posePoints(pair.them) : [])];
  if (!pts.length) return <p className="text-sm text-fg-muted">Not found in either clip.</p>;
  const half = Math.max(30, ...pts.map((p) => Math.abs(p[0]))) + 6;
  const top = Math.min(...pts.map((p) => p[1])) - 8;
  const bottom = Math.max(104, ...pts.map((p) => p[1])) + 4;
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-line" style={{ background: PAPER }}>
      {([["You", pair.you], [themLabel, pair.them]] as const).map(([who, pose]) => (
        <figure key={who} className="flex flex-col">
          {pose ? (
            <svg viewBox={`${-half} ${top} ${half * 2} ${bottom - top}`} className="block w-full" role="img" aria-label={`${pair.name}, ${who.toLowerCase()}`}>
              <line x1={-half + 4} x2={half - 4} y1={100.5} y2={100.5} stroke={INK} strokeWidth={0.5} opacity={0.35} />
              <LandmarkFigure p={pose} />
            </svg>
          ) : (
            <p className="grid flex-1 place-items-center px-3 py-10 text-center text-sm text-fg-muted">Not found in this clip</p>
          )}
          <figcaption className="pb-3 text-center text-sm">{who}</figcaption>
        </figure>
      ))}
    </div>
  );
}
