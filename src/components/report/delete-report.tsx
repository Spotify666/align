"use client";

import { useState } from "react";
import { Trash } from "../icons";

/** Delete a report: asked again in place, since it can't be undone. */
export function DeleteReport({ inAccount, onDelete }: { inAccount: boolean; onDelete: () => Promise<void> }) {
  const [state, setState] = useState<"idle" | "sure" | "busy" | "failed">("idle");
  if (state === "idle")
    return (
      <button type="button" className="btn btn-ghost" onClick={() => setState("sure")}>
        <Trash size={16} /> Delete
      </button>
    );
  return (
    <div role="group" aria-label="Delete this report" className="flex w-full flex-wrap items-center gap-3">
      <p className="w-full" role={state === "failed" ? "alert" : undefined}>
        {state === "failed" ? "It couldn't be deleted from your account, so nothing was. Check your connection and try again." : `Delete it from this device${inAccount ? " and your account" : ""}? It can't be undone.`}
      </p>
      <button
        type="button"
        className="btn btn-primary"
        disabled={state === "busy"}
        onClick={async () => {
          setState("busy");
          try {
            await onDelete();
          } catch {
            setState("failed");
          }
        }}
      >
        {state === "busy" ? "Deleting…" : "Delete it"}
      </button>
      <button type="button" className="btn btn-ghost" autoFocus disabled={state === "busy"} onClick={() => setState("idle")}>
        Keep it
      </button>
    </div>
  );
}
