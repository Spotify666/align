"use client";
// Two shots side by side at the same moments (backlift, foot down, contact), each moment found in
// its own clip: the batter's shot beside their last one filmed the same way, or beside the textbook.
// Both are framed alike (shot-picture.tsx), so a difference in shape is a difference in the movement.

import { useMemo, useState } from "react";
import type { AnalysisPayload, CaptureObservation } from "@/engine/types";
import { SHOWN, type AgeView } from "@/lib/age-view";
import { batterTrack } from "@/lib/batter-track";
import { textbookShot } from "@/lib/textbook";
import { Pills } from "../common/pills";
import type { CompareReference } from "./evidence-viewer";
import { momentsOf, sameMoment } from "./moments";
import { PicturePair } from "./shot-picture";

export function SideBySide({ p, obs, keyframes, previous, age }: { p: AnalysisPayload; obs: CaptureObservation; keyframes?: Record<number, string>; previous: CompareReference | null; age: AgeView }) {
  const [beside, setBeside] = useState<"previous" | "textbook">("textbook");
  const last = beside === "previous" ? previous : null;
  const pairs = useMemo(() => {
    const other = last ?? textbookShot(p.requested_shot ?? "front_foot_defence", p.handedness ?? obs.athlete.handedness);
    const [mine, theirs] = [batterTrack(obs), batterTrack(other.obs)];
    return momentsOf(p, obs).map((m) => ({
      name: m.name,
      you: { obs, track: mine, frame: m.frame },
      them: { obs: other.obs, track: theirs, frame: sameMoment(p, obs, m.frame, other) },
    }));
  }, [p, obs, last]);
  if (!pairs.length) return null;
  const names = ["You", last ? "Last time" : "Textbook"] as const;
  return (
    <section aria-labelledby="sbs-h">
      <h3 id="sbs-h" className="display text-2xl sm:text-3xl">Side by side</h3>
      {previous && (
        <div className="mt-4 max-w-md">
          <Pills
            label="Compare with"
            labelHidden
            options={[
              { id: "textbook", label: "The textbook" },
              { id: "previous", label: "Your last shot" },
            ]}
            value={beside}
            onChange={setBeside}
          />
        </div>
      )}
      <ol className="mt-5 grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
        {pairs.map((x) => (
          <li key={x.name}>
            <h4 className="mb-2 font-semibold">{x.name}</h4>
            <PicturePair you={x.you} them={x.them} keyframes={keyframes} shown={SHOWN[age]} names={names} what={x.name.toLowerCase()} />
          </li>
        ))}
      </ol>
      <p className="mt-4 text-sm text-fg-subtle">{last ? "Both were confirmed, and filmed the same way." : "The textbook is a drawing, not a real player."}</p>
    </section>
  );
}
