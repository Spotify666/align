"use client";
// What the batter adds to their own shot: a name, notes, tags, and whether it counts toward their
// usual. Kept on this device, and in their account when the shot is saved there, as each box is left.

import { useState } from "react";
import { ownTitle, SHOT_NAME, shotOf } from "@/lib/shot-words";
import { sendWords } from "@/lib/cloud";
import { updateAnalysis, type StoredAnalysis } from "@/lib/store";
import { USUAL_NEEDS } from "@/lib/usual";
import { Fold } from "../common/fold";

/** `remote`: the shot is in the batter's account and not on this device. */
export function ShotNotes({ shot, remote = false, onChange }: { shot: StoredAnalysis; remote?: boolean; onChange: (patch: Partial<StoredAnalysis>) => void }) {
  const [said, setSaid] = useState("");
  const save = async (patch: Pick<Partial<StoredAnalysis>, "title" | "notes" | "tags" | "representative">) => {
    const same = (Object.keys(patch) as Array<keyof typeof patch>).every((k) => JSON.stringify(patch[k]) === JSON.stringify(shot[k]));
    if (same) return;
    try {
      const sent = !shot.cloud || (await sendWords(shot.id, patch).then(() => true, () => false));
      if (remote && !sent) return setSaid("It couldn't be saved. Check your connection and try again.");
      const kept = sent || !shot.cloud ? patch : { ...patch, cloud: { ...shot.cloud, behind: true } };
      await updateAnalysis(shot.id, kept);
      onChange(kept);
      setSaid(sent ? "Saved." : "Saved on this device. It reaches your account the next time you open this shot signed in.");
    } catch {
      setSaid("It couldn't be saved on this device. Free some space and try again.");
    }
  };
  const name = SHOT_NAME[shotOf(shot)];
  return (
    <Fold as="h2" title={<span className="text-lg">Name and notes</span>} hint={shot.notes ? shot.notes.split("\n")[0]!.slice(0, 80) : "To find this shot again"}>
      <div className="grid max-w-2xl gap-5 sm:grid-cols-2">
        <label>
          <span className="text-sm font-semibold">Name</span>
          <input className="field mt-1.5" defaultValue={ownTitle(shot) ?? ""} placeholder={name} maxLength={120} onBlur={(e) => save({ title: e.target.value.trim() || name })} />
        </label>
        <label>
          <span className="text-sm font-semibold">Tags</span> <span className="text-sm text-fg-subtle">(with commas)</span>
          <input className="field mt-1.5" defaultValue={shot.tags.join(", ")} placeholder="nets, spin" onBlur={(e) => save({ tags: e.target.value.split(",").map((t) => t.trim()).filter(Boolean) })} />
        </label>
        <label className="sm:col-span-2">
          <span className="text-sm font-semibold">Notes</span>
          <textarea className="field mt-1.5 min-h-24" defaultValue={shot.notes} maxLength={4000} onBlur={(e) => save({ notes: e.target.value })} />
        </label>
        {shot.payload.analysis_status === "valid" && (
          <label className="flex min-h-12 cursor-pointer items-start gap-3 sm:col-span-2">
            <input type="checkbox" className="mt-0.5 h-6 w-6 shrink-0 accent-brand" checked={shot.representative} onChange={(e) => save({ representative: e.target.checked })} />
            <span>
              This is how I usually play it
              <span className="block text-sm text-fg-muted">Tick {USUAL_NEEDS} or more, and your usual is made from those alone.</span>
            </span>
          </label>
        )}
      </div>
      <p role="status" className="mt-3 min-h-6 text-sm text-fg-muted">{said}</p>
    </Fold>
  );
}
