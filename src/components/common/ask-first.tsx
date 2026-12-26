"use client";

import { useState, type ReactNode } from "react";

/**
 * Something that can't be undone: the button turns into the question where it stands, with the
 * safe answer already under the finger. If it fails, it says so and nothing has changed.
 */
export function AskFirst({ label, question, yes, busy, no = "Keep it", failed, onYes, className = "btn btn-ghost" }: { label: ReactNode; question: string; yes: string; busy: string; no?: string; failed: string; onYes: () => Promise<void>; className?: string }) {
  const [state, setState] = useState<"idle" | "sure" | "busy" | "failed">("idle");
  if (state === "idle")
    return (
      <button type="button" className={className} onClick={() => setState("sure")}>
        {label}
      </button>
    );
  return (
    <div role="group" aria-label={yes} className="flex w-full flex-wrap items-center gap-3">
      <p className="w-full" role={state === "failed" ? "alert" : undefined}>{state === "failed" ? failed : question}</p>
      <button
        type="button"
        className="btn btn-primary"
        disabled={state === "busy"}
        onClick={async () => {
          setState("busy");
          try {
            await onYes();
            setState("idle");
          } catch {
            setState("failed");
          }
        }}
      >
        {state === "busy" ? busy : yes}
      </button>
      <button type="button" className="btn btn-ghost" autoFocus disabled={state === "busy"} onClick={() => setState("idle")}>
        {no}
      </button>
    </div>
  );
}
