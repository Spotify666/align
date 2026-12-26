"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { currentUser, latestConsent, SavedElsewhere, saveToCloud, setConsent } from "@/lib/cloud";
import { getAnalysis, type StoredAnalysis } from "@/lib/store";
import { Check, Upload } from "../icons";

type S = "checking" | "signed_out" | "ready" | "confirm" | "saving" | "saved" | "error";

/** `onSaved`: the report is told at once, so a name given or a delete right after reaches the account too. */
export function CloudSave({ id, onSaved }: { id: string; onSaved: (cloud: StoredAnalysis["cloud"]) => void }) {
  const [s, setS] = useState<S>("checking");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      const stored = await getAnalysis(id);
      if (stored?.cloud) return setS("saved");
      const user = await currentUser().catch(() => null);
      setS(user ? "ready" : "signed_out");
    })();
  }, [id]);

  async function go(agreed = false) {
    try {
      if (agreed) await setConsent("cloud_storage", true);
      if (!(await latestConsent("cloud_storage"))) return setS("confirm");
      setS("saving");
      const frames = await keyframeBlobs(id);
      onSaved(await saveToCloud(id, frames));
      setS("saved");
    } catch (e) {
      setMsg(e instanceof SavedElsewhere ? "This shot is already saved in another account." : "It wasn't saved. Check your connection and try again.");
      setS("error");
    }
  }

  if (s === "checking") return null;
  if (s === "signed_out")
    return (
      <Link href={`/signin?next=/report/${id}`} className="btn btn-ghost">
        <Upload size={16} /> Save to account
      </Link>
    );
  if (s === "saved")
    return (
      <span className="inline-flex min-h-12 items-center gap-2 pr-2 text-fg-muted">
        <Check size={18} className="text-ok" /> Saved to your account
      </span>
    );
  if (s === "confirm")
    return (
      <span className="flex w-full flex-wrap items-center gap-3">
        <span className="w-full">Keep the report, its still pictures and the tracked points in your account? Never the video.</span>
        <button className="btn btn-primary" onClick={() => go(true)}>Agree and save</button>
        <button className="btn btn-ghost" onClick={() => setS("ready")}>Cancel</button>
      </span>
    );
  return (
    <span className="flex items-center gap-2">
      <button className="btn btn-ghost" onClick={() => go()} disabled={s === "saving"}>
        <Upload size={16} /> {s === "saving" ? "Saving…" : "Save to account"}
      </button>
      {s === "error" && <span className="text-sm text-bad" role="alert">{msg}</span>}
    </span>
  );
}

async function keyframeBlobs(id: string): Promise<Record<number, Blob>> {
  const stored = await getAnalysis(id);
  if (!stored) return {};
  const out: Record<number, Blob> = {};
  const db = await new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open("align");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  await Promise.all(
    stored.payload.evidence_frames.map(
      (f) =>
        new Promise<void>((resolve) => {
          const req = db.transaction(["keyframes"], "readonly").objectStore("keyframes").get(`${id}:${f}`);
          req.onsuccess = () => {
            if (req.result) out[f] = req.result as Blob;
            resolve();
          };
          req.onerror = () => resolve();
        }),
    ),
  );
  return out;
}
