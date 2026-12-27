"use client";

import { AskFirst } from "../common/ask-first";
import { Trash } from "../icons";

/** Delete a report: asked again in place, since it can't be undone. */
export function DeleteReport({ inAccount, onDelete }: { inAccount: boolean; onDelete: () => Promise<void> }) {
  return (
    <AskFirst
      label={<><Trash size={16} /> Delete</>}
      question={`Delete it from this device${inAccount ? " and your account" : ""}? It can't be undone.`}
      yes="Delete it"
      busy="Deleting…"
      failed="It couldn't be deleted from your account, so nothing was. Sign in, or check your connection, and try again."
      onYes={onDelete}
    />
  );
}
