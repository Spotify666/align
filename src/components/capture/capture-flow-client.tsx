"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { CheckIntro } from "./check-intro";
import { Lock, Record as RecordIcon, Upload } from "../icons";

/**
 * The same screen before its code has arrived: drawn by the server, so it is there at once, with
 * its two buttons waiting in the places they will have. If it takes long it says so and offers a
 * way out.
 */
function Arriving() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="mx-auto max-w-xl px-4 py-6 sm:px-6 sm:py-10" aria-busy>
      <CheckIntro says="Film one defence from the side, head to feet in the picture.">
        <div className="space-y-3">
          <button type="button" className="btn btn-primary btn-lg w-full pointer-fine:hidden" disabled>
            <RecordIcon size={22} />
            Record a shot
          </button>
          <button type="button" className="btn btn-lg w-full border border-line-strong pointer-fine:border-0 pointer-fine:bg-brand pointer-fine:text-brand-fg" disabled>
            <Upload size={22} />
            Upload a video
          </button>
          <p className="flex items-center justify-center gap-2 pt-1 text-sm text-fg-muted">
            <Lock size={16} className="shrink-0" />
            Checked on this device. Never uploaded.
          </p>
        </div>
        {slow && (
          <div className="tl-in space-y-3 text-sm" role="status">
            <p className="text-fg-muted">This is taking longer than usual. The page needs your connection once; the check itself runs on this device.</p>
            <button type="button" className="btn btn-ghost" onClick={() => window.location.reload()}>
              Reload the page
            </button>
          </div>
        )}
      </CheckIntro>
    </div>
  );
}

// Client-only: the flow reads the on-device profile and uses camera/video APIs.
export const CaptureFlowClient = dynamic(() => import("./capture-flow").then((m) => m.CaptureFlow), { ssr: false, loading: Arriving });
