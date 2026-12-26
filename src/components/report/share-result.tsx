"use client";
// Showing a result to someone: a coach, a parent, the team's group. The sheet shows the very picture
// that will go (result-card.ts), then hands it to the phone's or computer's own share sheet; where
// there is none, the picture is kept instead. Nothing is sent by Aline, and nothing leaves the
// device until the person chooses where to.

import { useEffect, useRef, useState } from "react";
import { answerAsText } from "@/lib/answer-words";
import { openSheet } from "@/lib/open-sheet";
import { copyText, saveFile, shareFile } from "@/lib/share";
import { Share } from "../icons";
import { CARD, resultCard, type CardOf } from "./result-card";

export function ShareResult(of: CardOf) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="inline-flex min-h-12 items-center gap-2 px-2 text-fg-muted hover:text-fg" onClick={() => setOpen(true)}>
        <Share size={18} /> Share
      </button>
      {open && <ShareSheet of={of} onClose={() => setOpen(false)} />}
    </>
  );
}

function ShareSheet({ of, onClose }: { of: CardOf; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  // What was asked for when the sheet opened: a report re-read behind it doesn't draw it again.
  const [asked] = useState(of);
  const [card, setCard] = useState<{ url: string; file: File } | "failed" | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => openSheet(dialog.current), []);
  useEffect(() => {
    let live = true;
    let url = "";
    resultCard(asked)
      .then((blob) => {
        if (!live) return;
        url = URL.createObjectURL(blob);
        setCard({ url, file: new File([blob], `aline-${asked.p.requested_shot === "back_foot_defence" ? "back" : "front"}-foot-${(asked.filmed ?? asked.p.created_at).slice(0, 10)}.png`, { type: "image/png" }) });
      })
      .catch(() => live && setCard("failed"));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [asked]);

  const words = answerAsText(asked.verdict, asked.lines, typeof location === "undefined" ? "" : location.origin);
  const made = card && card !== "failed" ? card : null;
  const sends = !!made && typeof navigator.canShare === "function" && navigator.canShare({ files: [made.file] });
  const keep = () => {
    if (!made) return;
    saveFile({ name: made.file.name, blob: made.file });
    setSaid("Saved with your downloads.");
  };
  return (
    <dialog ref={dialog} className="hold-sheet" aria-labelledby="share-h" onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
      <div className="mx-auto max-h-[92dvh] w-full max-w-xl overflow-y-auto p-5 pt-6 sm:p-7">
        <div className={`grid gap-x-7 gap-y-5 ${card === "failed" ? "" : "sm:grid-cols-[auto_1fr] sm:grid-rows-[auto_1fr]"}`}>
          <div>
            <h2 id="share-h" className="display text-[min(1.75rem,12.5vw)]">Share this result</h2>
            <p className="mt-1 text-fg-muted">A drawing of the shot. No photo, video or name is in it.</p>
          </div>
          {card !== "failed" && (
            <div
              className="mx-auto overflow-hidden rounded-2xl border border-line-strong bg-stage [--tall:min(42dvh,26rem)] sm:order-first sm:row-span-2 sm:[--tall:min(92dvh-3.5rem,22rem)]"
              style={{ aspectRatio: `${CARD.w} / ${CARD.h}`, width: `min(100%, calc(var(--tall) * ${CARD.w / CARD.h}))` }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {made ? <img src={made.url} alt={words} className="block h-full w-full" /> : <p role="status" className="grid h-full place-items-center text-fg-muted">Drawing it…</p>}
            </div>
          )}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))] content-end gap-3">
            {card === "failed" && <p role="alert" className="col-span-full">This device couldn&apos;t draw the picture. The words can still be copied.</p>}
            {sends && (
              <button
                type="button"
                className="btn btn-primary btn-lg col-span-full"
                onClick={async () => {
                  const how = await shareFile(made!.file);
                  if (how === "shared") dialog.current?.close();
                  else if (how === "failed") setSaid("It couldn't be handed over. Save the picture and send it yourself.");
                }}
              >
                Send it
              </button>
            )}
            {card !== "failed" && (
              <button type="button" className={`btn whitespace-nowrap ${sends ? "btn-ghost px-3" : "btn-primary btn-lg col-span-full"}`} disabled={!made} onClick={keep}>
                Save the picture
              </button>
            )}
            <button
              type="button"
              className={`btn btn-ghost whitespace-nowrap px-3 ${sends ? "" : "col-span-full"}`}
              onClick={async () => setSaid((await copyText(words)) === "copied" ? "Copied. Paste it into a message." : "This browser didn't allow copying.")}
            >
              Copy the words
            </button>
            <p role="status" className="col-span-full min-h-6 text-center text-sm text-fg-muted">{said}</p>
            <button type="button" className="btn btn-quiet col-span-full" onClick={() => dialog.current?.close()}>Close</button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
