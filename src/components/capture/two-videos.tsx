"use client";

import Link from "next/link";

// Two angles of one ball: filmed by two phones at once. Where the phones go, then the two
// videos, one slot at a time: a side video and a front video, each shown (its picture, name and
// length, with a tick) as soon as it is chosen, so the batter sees both were taken before
// anything starts. Two videos at most, and said before anything is chosen: each slot's picker
// takes exactly one video, so a third can't even be picked (no picker that takes several at once,
// which phones also make easy to miss). Aline still reads each video's angle itself and puts
// them right.

import { useEffect, useState } from "react";
import { Fold } from "@/components/common/fold";
import { Camera, Check, Chevron, Upload } from "../icons";
import { CameraLineUp } from "./camera-line-up";
import { DualPlan } from "./pitch-guide";

export const VIDEO_ACCEPT = "video/*,.mp4,.mov,.m4v,.webm,.mkv,.3gp";

export type TwoSlots = { side: File | null; front: File | null };
type Slot = keyof TwoSlots;

const SLOT_NAME: Record<Slot, string> = { side: "Side video", front: "Front video" };
const SLOT_HINT: Record<Slot, string> = { side: "Filmed from the side", front: "Filmed from the bowler's end" };

/** The session, in order. Short on purpose: the plan shows where the phones go. */
const SESSION_STEPS = [
  "Put one phone at the side and one straight behind the bowler's stumps.",
  "Start both recordings with the sound on, then play one ball.",
  "Send the other phone's video to this one, and add both here.",
];

const isVideo = (f: File) => f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv|3gp)$/i.test(f.name);
/** The same file chosen twice (a phone gives a new File object each time it is picked). */
const sameFile = (a: File, b: File) => a === b || (a.name === b.name && a.size === b.size && a.lastModified === b.lastModified);

const seconds = (s: number) => (Number.isFinite(s) && s > 0 ? `${s < 10 ? s.toFixed(1) : Math.round(s)} s` : "");

const thumbs = new WeakMap<File, Promise<{ src: string | null; duration: number }>>();

/**
 * One still from a video (half a second in) and its length, read once per file and kept as a
 * small picture. The video is let go straight after, so no extra video decoder stays open
 * while the analysis needs them (phones have only a few).
 */
function grabThumb(file: File) {
  let p = thumbs.get(file);
  if (!p) {
    p = new Promise((resolve) => {
      const v = document.createElement("video");
      const u = URL.createObjectURL(file);
      let duration = NaN;
      let settled = false;
      const done = (src: string | null) => {
        if (settled) return;
        settled = true;
        v.removeAttribute("src");
        v.load();
        URL.revokeObjectURL(u);
        resolve({ src, duration });
      };
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      v.onloadedmetadata = () => {
        duration = v.duration;
        v.currentTime = Number.isFinite(duration) ? Math.min(0.5, duration / 2) : 0;
      };
      v.onseeked = () => {
        try {
          const w = 192;
          const h = Math.max(1, Math.round((w * v.videoHeight) / Math.max(1, v.videoWidth)));
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          c.getContext("2d")!.drawImage(v, 0, 0, w, h);
          done(c.toDataURL("image/jpeg", 0.75));
        } catch {
          done(null);
        }
      };
      v.onerror = () => done(null);
      setTimeout(() => done(null), 8000);
      v.src = u;
    });
    thumbs.set(file, p);
  }
  return p;
}

function useThumb(file: File | null) {
  const [t, setT] = useState<{ file: File; src: string | null; duration: number } | null>(null);
  useEffect(() => {
    if (!file) return;
    let alive = true;
    void grabThumb(file).then((r) => alive && setT({ file, ...r }));
    return () => {
      alive = false;
    };
  }, [file]);
  return t && t.file === file ? t : null;
}

/** The video's still, filling its box (blank until it is read). */
export function VideoThumb({ file, className = "" }: { file: File; className?: string }) {
  const t = useThumb(file);
  if (!t?.src) return null;
  // A data URL made on this device: nothing for the image optimiser to do.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={t.src} alt="" aria-hidden className={`pointer-events-none h-full w-full object-cover ${className}`} />;
}

function SlotCard({ slot, file, onPick }: { slot: Slot; file: File | null; onPick: (files: File[]) => void }) {
  const length = seconds(useThumb(file)?.duration ?? NaN);
  return (
    <label
      className={`flex min-w-0 cursor-pointer flex-col gap-2 rounded-2xl border-2 p-2.5 transition-colors has-focus-visible:border-brand ${file ? "border-brand" : "border-line-strong hover:border-fg-muted"}`}
    >
      <span className="flex items-center justify-between gap-2 px-0.5">
        <span className="text-sm font-semibold">{SLOT_NAME[slot]}</span>
        {file && (
          <span className="step-done flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand text-brand-fg" aria-label="chosen">
            <Check size={13} />
          </span>
        )}
      </span>
      <span className="relative block aspect-[4/3] overflow-hidden rounded-xl bg-line big:min-h-[210px]">
        {file ? (
          <VideoThumb file={file} />
        ) : (
          <span className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 px-2 text-center text-fg-muted">
            <Upload size={22} className="big:hidden" />
            <span className="text-sm font-medium text-fg">Choose</span>
            <span className="text-xs">{SLOT_HINT[slot]}</span>
          </span>
        )}
      </span>
      {file ? (
        <span className="min-w-0 px-0.5 text-xs">
          <span className="block truncate font-medium">{file.name}</span>
          <span className="flex justify-between gap-2 text-fg-muted">
            {length && <span>{length}</span>}
            <span className="underline underline-offset-2">Change</span>
          </span>
        </span>
      ) : (
        <span className="px-0.5 text-xs text-fg-subtle">Not chosen yet</span>
      )}
      <input
        type="file"
        accept={VIDEO_ACCEPT}
        className="sr-only"
        aria-label={`Choose the ${SLOT_NAME[slot].toLowerCase()}`}
        onChange={(e) => {
          onPick(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
    </label>
  );
}

/** The first video, already checked: kept while the other angle is chosen again. */
function DoneCard({ slot, file, title }: { slot: Slot; file: File | null; title: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-2xl border-2 border-brand p-2.5">
      <span className="flex items-center justify-between gap-2 px-0.5">
        <span className="text-sm font-semibold">{SLOT_NAME[slot]}</span>
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand text-brand-fg" aria-label="checked">
          <Check size={13} />
        </span>
      </span>
      <span className="relative block aspect-[4/3] overflow-hidden rounded-xl bg-line">{file && <VideoThumb file={file} />}</span>
      <span className="min-w-0 px-0.5 text-xs">
        <span className="block truncate font-medium">{file?.name ?? title}</span>
        <span className="text-fg-muted">Checked</span>
      </span>
    </div>
  );
}

/**
 * The two slots and the button that starts both. With `done`, the first video of the pair is
 * already checked (the second was refused): it stays, and only the other angle is chosen again.
 */
export function TwoVideoPicker({
  slots,
  onChange,
  onStart,
  onClose,
  done,
  onStartOne,
  onStartAgain,
}: {
  slots: TwoSlots;
  onChange: (s: TwoSlots) => void;
  onStart: (files: [File, File]) => void;
  onClose: () => void;
  done?: { slot: Slot; file: File | null; title: string };
  onStartOne?: (f: File) => void;
  onStartAgain?: () => void;
}) {
  const [next, setNext] = useState<File | null>(null);
  // Recording one angle with this phone: the line-up screen, opened for that camera position.
  const [recording, setRecording] = useState<Slot | null>(null);
  // Why the last choice wasn't taken (not a video, or the same video as the other slot).
  const [note, setNote] = useState<string | null>(null);
  if (done) {
    const other: Slot = done.slot === "side" ? "front" : "side";
    const pickNext = (files: File[]) => {
      const video = files.find(isVideo) ?? null;
      if (!video) return setNote(files.length ? "That file isn't a video. Choose a video." : null);
      if (done.file && sameFile(done.file, video)) return setNote(`That's the ${done.slot} video again. Choose the video from the other phone.`);
      setNote(null);
      setNext(video);
    };
    const cards = [<DoneCard key="done" slot={done.slot} file={done.file} title={done.title} />, <SlotCard key="next" slot={other} file={next} onPick={pickNext} />];
    return (
      <section aria-labelledby="two-h" className="space-y-5">
        <Head says="Two videos of the same ball, filmed at the same time." back="Start again" onBack={onStartAgain} />
        <div className="grid grid-cols-2 gap-3 big:grid-cols-1">{done.slot === "side" ? cards : [...cards].reverse()}</div>
        <p aria-live="polite">
          {note ? (
            <span className="font-medium text-warn">{note}</span>
          ) : next ? (
            <span className="font-medium">2 of 2 videos chosen.</span>
          ) : (
            <span className="text-fg-muted">{`${SLOT_NAME[done.slot]} checked. Now choose the ${other} video again.`}</span>
          )}
        </p>
        <button type="button" className="btn btn-primary btn-lg w-full" disabled={!next} onClick={() => next && onStartOne?.(next)}>
          Check the {other} video
        </button>
      </section>
    );
  }
  const pick = (slot: Slot) => (files: File[]) => {
    const video = files.find(isVideo);
    if (!video) return setNote(files.length ? "That file isn't a video. Choose a video." : null);
    const other = slots[slot === "side" ? "front" : "side"];
    if (other && sameFile(other, video)) return setNote(`That's the same video as the ${slot === "side" ? "front" : "side"} one. Choose the video from the other phone.`);
    setNote(null);
    onChange({ ...slots, [slot]: video });
  };
  const both = slots.side && slots.front;
  const missing = !slots.side && !slots.front ? null : !slots.side ? "side" : !slots.front ? "front" : null;
  return (
    <section aria-labelledby="two-h" className="space-y-5">
      <Head says="Two phones film the same ball: one at the side, one in front." back="Back" onBack={onClose} />
      <DualPlan />
      <div className="grid grid-cols-2 gap-3 big:grid-cols-1">
        {(["side", "front"] as const).map((slot) => (
          <div key={slot} className="flex min-w-0 flex-col gap-2">
            <SlotCard slot={slot} file={slots[slot]} onPick={pick(slot)} />
            <button type="button" onClick={() => setRecording(slot)} aria-label={`Record the ${slot} video with this phone`} className="pill gap-1.5 pointer-fine:hidden">
              <Camera size={16} />
              Record here
            </button>
          </div>
        ))}
      </div>
      {recording && (
        <CameraLineUp
          initialView={recording === "side" ? "side" : "end"}
          onClose={() => setRecording(null)}
          onFiles={(files) => pick(recording)(Array.from(files ?? []))}
        />
      )}
      <p aria-live="polite">
        {note ? (
          <span className="font-medium text-warn">{note}</span>
        ) : both ? (
          <span className="font-medium">2 of 2 videos chosen.</span>
        ) : (
          <span className="text-fg-muted">
            {missing ? `1 of 2 chosen. Now the ${missing} video.` : "Choose both videos."}
          </span>
        )}
      </p>
      <button type="button" className="btn btn-primary btn-lg w-full" disabled={!both} onClick={() => both && onStart([slots.side!, slots.front!])}>
        Check both videos
      </button>
      <div className="border-t border-line">
        <Fold title="How to do it" hint="Same ball, same time, sound on">
          <ol className="grid list-decimal gap-2 pl-5 text-fg-muted">
            {SESSION_STEPS.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ol>
        </Fold>
        <Link href="/check/pair" className="flex min-h-[4.25rem] items-center justify-between gap-4 border-b border-line py-3">
          <span>
            <span className="block font-semibold">Pair two phones</span>
            <span className="mt-0.5 block text-sm text-fg-muted">Both have Aline? They count down and start together.</span>
          </span>
          <Chevron size={20} className="shrink-0 text-fg-subtle" />
        </Link>
      </div>
    </section>
  );
}

/** The heading of both states, with the way back. */
function Head({ says, back, onBack }: { says: string; back: string; onBack?: () => void }) {
  return (
    <div>
      <button type="button" onClick={onBack} className="-ml-1 mb-1 inline-flex min-h-11 items-center gap-1 pr-3 font-medium text-fg-muted hover:text-fg">
        <Chevron size={18} className="rotate-180" />
        {back}
      </button>
      <h1 id="two-h" className="display text-title sm:text-5xl">Two angles, one ball</h1>
      <p className="mt-2 text-lg leading-snug text-fg-muted">{says}</p>
    </div>
  );
}

export type TwoRun = { files: [File, File]; step: 1 | 2; firstAngle: "side" | "end" | null };

/** While two videos are analysed: both, one after the other, each with where it is. */
export function TwoVideoStrip({ run }: { run: TwoRun }) {
  return (
    <ol className="grid grid-cols-2 gap-3 big:grid-cols-1" aria-label="Your two videos">
      {run.files.map((f, i) => {
        const n = (i + 1) as 1 | 2;
        const state = run.step === n ? "now" : run.step > n ? "done" : "next";
        const angle = n === 1 && run.firstAngle ? (run.firstAngle === "side" ? "side angle" : "front angle") : null;
        return (
          <li key={`${f.name}-${f.size}`} className={`flex min-w-0 items-center gap-2.5 rounded-2xl p-2 ${state === "now" ? "border-2 border-brand" : "border border-line"}`} aria-current={state === "now" ? "step" : undefined}>
            <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-line">
              <VideoThumb file={f} className={state === "next" ? "opacity-60" : ""} />
              {state === "done" && (
                <span className="step-done absolute inset-0 m-auto flex h-6 w-6 items-center justify-center rounded-full bg-brand text-brand-fg" aria-label="done">
                  <Check size={14} />
                </span>
              )}
            </span>
            <span className="min-w-0 text-xs">
              <span className="block font-semibold">Video {n}</span>
              <span className="block truncate text-fg-muted">{f.name}</span>
              <span className={`block ${state === "now" ? "font-medium" : "text-fg-subtle"}`}>{state === "now" ? "Checking now" : state === "done" ? `Done${angle ? `, ${angle}` : ""}` : "Next"}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
