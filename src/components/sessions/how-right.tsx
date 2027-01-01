"use client";
// How often Aline was right, by the batter's own answers, and those shots as one file to hand over
// (lib/test-shots.ts). Nothing is sent by Aline: the file goes where the person sends it.

import { useState } from "react";
import { saveFile, shareFile } from "@/lib/share";
import { getTracks, type StoredAnalysis } from "@/lib/store";
import { packTestShots, tally } from "@/lib/test-shots";
import { Fold } from "../common/fold";

export function HowRight({ shots }: { shots: StoredAnalysis[] }) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const t = tally(shots);
  if (t.answered === 0) return null;
  const make = async () => {
    setBusy(true);
    setSaid("");
    try {
      const rows = await Promise.all(shots.filter((a) => a.played).map(async (shot) => ({ shot, tracks: await getTracks(shot.id) })));
      const text = await packTestShots(rows.flatMap((r) => (r.tracks ? [{ shot: r.shot, tracks: r.tracks }] : [])));
      // A .txt: phones refuse to share other kinds of data file.
      setFile(new File([text], "aline-test-shots.txt", { type: "text/plain" }));
    } catch {
      setSaid("The file couldn't be made. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const canSend = !!file && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
  const save = () => {
    saveFile({ name: file!.name, blob: file! });
    setSaid("Saved with your downloads.");
  };
  return (
    <Fold as="h2" title="How often is Aline right?" hint={`${t.right} of ${t.answered}, by your answers`}>
      <dl className="grid max-w-sm grid-cols-3 gap-3 big:grid-cols-1">
        {([["Right", t.right], ["Wrong", t.wrong], ["Couldn't tell", t.unsure]] as const).map(([name, n]) => (
          <div key={name} className="flex flex-col-reverse">
            <dt className="text-sm text-fg-muted">{name}</dt>
            <dd className="display num text-3xl">{n}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 max-w-xl text-fg-muted">These shots as one file, to help make Aline better. Body points and your answers, no video and no name.</p>
      <div className="mt-4 flex flex-wrap gap-3">
        {!file && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void make()}>{busy ? "Making it…" : "Make the file"}</button>}
        {canSend && <button type="button" className="btn btn-ghost" onClick={async () => { if ((await shareFile(file!)) === "failed") setSaid("It couldn't be handed over. Save the file and send it yourself."); }}>Send the file</button>}
        {file && <button type="button" className="btn btn-ghost" onClick={save}>Save the file</button>}
      </div>
      <p role="status" className="mt-3 text-sm text-fg-muted">{said}</p>
    </Fold>
  );
}
