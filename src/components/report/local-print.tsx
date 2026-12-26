"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { decodeTracks } from "@/engine/tracks-codec";
import type { CaptureObservation } from "@/engine/types";
import { getAnalysis, getKeyframes, getTracks, type StoredAnalysis } from "@/lib/store";
import { loadCloudAnalysis } from "@/lib/cloud";
import { PageLoading } from "@/components/common/page-loading";
import { PrintReport } from "./print-report";

type State = { kind: "loading" } | { kind: "missing" } | { kind: "ready"; stored: Pick<StoredAnalysis, "payload" | "title" | "session" | "recordedAt">; obs: CaptureObservation; keyframes: Record<number, string> };

/** The printed report of an analysis saved on this device (or in the batter's account). */
export function LocalPrint({ id }: { id: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  useEffect(() => {
    let alive = true;
    (async () => {
      const [stored, tracks] = await Promise.all([getAnalysis(id), getTracks(id)]);
      if (stored && tracks) {
        const [obs, keyframes] = await Promise.all([decodeTracks(tracks), getKeyframes(id, stored.payload.evidence_frames)]);
        return alive && setState({ kind: "ready", stored, obs, keyframes });
      }
      const cloud = await loadCloudAnalysis(id).catch(() => null);
      if (!alive) return;
      if (!cloud) return setState({ kind: "missing" });
      setState({ kind: "ready", stored: { payload: cloud.payload, title: cloud.title, recordedAt: cloud.recordedAt }, obs: cloud.obs, keyframes: cloud.keyframes });
    })().catch(() => alive && setState({ kind: "missing" }));
    return () => {
      alive = false;
    };
  }, [id]);

  if (state.kind === "loading") return <PageLoading what="Laying out your report…" />;
  if (state.kind === "missing")
    return (
      <main id="main" className="mx-auto max-w-2xl px-4 py-14 sm:px-6">
        <h1 className="display text-[2.2rem] sm:text-5xl">This report isn&apos;t here</h1>
        <p className="mt-4 text-lg text-fg-muted">A report stays on the device that made it, unless it was saved to an account.</p>
        <Link href="/sessions" className="btn btn-primary btn-lg mt-8">Your shots</Link>
      </main>
    );
  return <PrintReport payload={state.stored.payload} obs={state.obs} keyframes={state.keyframes} filmed={state.stored.recordedAt} title={["Front-foot defence", "Back-foot defence"].includes(state.stored.title) ? undefined : state.stored.title} backHref={`/report/${id}`} unchosen={state.stored.session?.intended === null} session={state.stored.session} />;
}
