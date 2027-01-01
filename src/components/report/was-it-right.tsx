"use client";
// Asked under the batter's own answer: was Aline right? One tap when it was, one more to say which
// shot it really was. Kept on this device with the shot; the result itself never changes.

import { useState } from "react";
import type { StoredAnalysis } from "@/lib/store";
import { PLAYED, playedWords, saidShot, scoreOf, type Played } from "@/lib/test-shots";
import { Pills } from "../common/pills";

const YES_NO = [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }] as const;

export function WasItRight({ shot, onAnswer }: { shot: StoredAnalysis; onAnswer: (played: Played) => Promise<void> }) {
  const said = saidShot(shot.payload);
  const [asking, setAsking] = useState(!shot.played);
  const [no, setNo] = useState(said === null);
  const [failed, setFailed] = useState(false);
  const answer = async (played: Played) => {
    try {
      await onAnswer(played);
      setFailed(false);
      setAsking(false);
    } catch {
      setFailed(true);
    }
  };
  if (!asking && shot.played) {
    const right = scoreOf(shot.payload, shot.played) === "right";
    return (
      <p role="status" className="text-fg-muted">
        {right ? "You said this is right." : `You said it was ${playedWords(shot.played)}.`}{" "}
        <button type="button" className="inline-flex min-h-11 items-center px-1 text-fg underline underline-offset-4" onClick={() => { setNo(!right); setAsking(true); }}>Change</button>
      </p>
    );
  }
  return (
    <div className="space-y-5">
      {said !== null && (
        <div className="max-w-xs">
          <Pills label="Did Aline name the right shot?" options={YES_NO} value={no ? "no" : null} onChange={(a) => (a === "yes" ? void answer(said) : setNo(true))} />
        </div>
      )}
      {no && <Pills label="Which shot was it?" options={PLAYED.filter((o) => o.id !== said)} value={shot.played ?? null} onChange={(p) => void answer(p)} columns={3} />}
      {failed && <p role="alert" className="text-bad">It couldn&apos;t be saved on this device. Free some space and try again.</p>}
    </div>
  );
}
