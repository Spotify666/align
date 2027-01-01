"use client";

import Link from "next/link";
import { useRef, useState, type RefObject } from "react";
import { Fold } from "@/components/common/fold";
import type { AngleFamily } from "@/engine/angles";
import type { TargetShot } from "@/engine/types";
import { isMinor, type LocalProfile } from "@/lib/store";
import { Chevron, Lock, Record as RecordIcon, Upload } from "../icons";
import { AnalysisOptions } from "./analysis-options";
import { BeforeFirst } from "./before-first";
import { CameraLineUp } from "./camera-line-up";
import { CheckIntro } from "./check-intro";
import { VIDEO_EXT } from "./flow-helpers";
import { PitchGuide } from "./pitch-guide";
import { ShotChooser } from "./shot-chooser";
import { TwoVideoPicker, VIDEO_ACCEPT, type TwoSlots } from "./two-videos";

/** What the batter asked for, kept until they have agreed to it (the first time only). */
type Want = { action: string } & (
  | { does: "pick"; input: RefObject<HTMLInputElement | null> }
  | { does: "files"; files: File[] }
  | { does: "open"; open: () => void }
);

/** A smaller way in: a name, what it is for, and the whole row to press. */
function Way({ title, note, onClick }: { title: string; note: string; onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="flex min-h-16 w-full items-center justify-between gap-4 rounded-2xl px-1 py-2 text-left transition-colors hover:bg-tint">
        <span className="min-w-0">
          <span className="block font-medium">{title}</span>
          <span className="block text-sm text-fg-muted">{note}</span>
        </span>
        <Chevron size={18} className="shrink-0 text-fg-subtle" />
      </button>
    </li>
  );
}

/**
 * Adding a shot. Two large ways in, record or upload, ready to press from the first moment;
 * everything else (photos, two angles, options, how to film) is one row each and closed. The
 * agreement is asked for when it is needed, in the sheet the first tap opens (before-first.tsx),
 * not as a box to find and tick before anything works.
 */
export function AddScreen({
  profile,
  onProfile,
  guardianOk,
  onGuardian,
  shot,
  onShot,
  pair,
  paired,
  two,
  onFiles,
}: {
  profile: LocalProfile;
  onProfile: (next: LocalProfile) => void;
  /** Under 18: a parent or guardian agreed, asked on each visit. */
  guardianOk: boolean;
  onGuardian: () => void;
  /** The shot the batter named, or null: Aline finds it. */
  shot: TargetShot | null;
  onShot: (shot: TargetShot | null) => void;
  /** Adding the other angle of a ball already checked. */
  pair: { id: string; title: string; family: AngleFamily } | null;
  /** This ball already has both of its angles. */
  paired: { a: string; b: string } | null;
  /** Two videos of one ball: the slots, and the run whose second video was refused. */
  two: {
    open: boolean;
    onOpen: (open: boolean) => void;
    slots: TwoSlots;
    onSlots: (slots: TwoSlots) => void;
    /** The first video, already checked: only the other angle is chosen again. */
    first: File | null;
    again: boolean;
    onSecond: (file: File) => void;
    onStartAgain: () => void;
  };
  onFiles: (files: FileList | File[] | null) => void;
}) {
  const upload = useRef<HTMLInputElement>(null);
  const photos = useRef<HTMLInputElement>(null);
  const record = useRef<HTMLInputElement>(null);
  const snap = useRef<HTMLInputElement>(null);
  const [want, setWant] = useState<Want | null>(null);
  const [lineUp, setLineUp] = useState(false);
  const [dragging, setDragging] = useState(false);

  const agreed = profile.consentProcessing && (!isMinor(profile.ageBand) || guardianOk);
  const act = (w: Want) => {
    if (w.does === "pick") w.input.current?.click();
    else if (w.does === "files") onFiles(w.files);
    else w.open();
  };
  const go = (w: Want) => (agreed ? act(w) : setWant(w));
  const take = (list: FileList | File[] | null) => {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    // Two videos dropped together go into the two angle slots, to be seen before they start.
    const videos = files.filter((f) => f.type.startsWith("video/") || VIDEO_EXT.test(f.name));
    if (videos.length === 2 && !pair && !paired)
      return go({
        action: "Agree",
        does: "open",
        open: () => {
          two.onSlots({ side: videos[0]!, front: videos[1]! });
          two.onOpen(true);
        },
      });
    go({ action: "Agree and check it", does: "files", files });
  };
  const input = (ref: RefObject<HTMLInputElement | null>, accept: string, extra: { multiple?: boolean; capture?: "environment" } = {}) => (
    <input
      ref={ref}
      type="file"
      accept={accept}
      {...extra}
      className="sr-only"
      tabIndex={-1}
      aria-hidden
      onChange={(e) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = "";
        take(files);
      }}
    />
  );

  const sheet = want && (
    <BeforeFirst
      profile={profile}
      action={want.action}
      onClose={() => setWant(null)}
      onAgree={(next) => {
        onProfile(next);
        if (isMinor(next.ageBand)) onGuardian();
        act(want);
      }}
    />
  );

  if (two.again && pair)
    return (
      <TwoVideoPicker
        slots={two.slots}
        onChange={two.onSlots}
        onStart={onFiles}
        onClose={() => two.onOpen(false)}
        done={{ slot: pair.family === "side" ? "side" : "front", file: two.first, title: pair.title }}
        onStartOne={two.onSecond}
        onStartAgain={two.onStartAgain}
      />
    );
  if (two.open && !pair && !paired) return <TwoVideoPicker slots={two.slots} onChange={two.onSlots} onStart={onFiles} onClose={() => two.onOpen(false)} />;

  const named = shot === "back_foot_defence" ? "back-foot defence" : shot === "front_foot_defence" ? "front-foot defence" : "defence";
  return (
    <div
      className={`rounded-3xl ${dragging ? "outline-2 outline-dashed outline-brand outline-offset-8" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        take(e.dataTransfer.files);
      }}
    >
      <CheckIntro
        title={pair ? "Add the other angle" : undefined}
        says={
          pair ? (
            <>Other angle for “{pair.title}”: the same ball, filmed from the {pair.family === "side" ? "front (the bowler's end)" : "side"}.</>
          ) : (
            <>Film one {named} from the side, head to feet in the picture.</>
          )
        }
      >
        {paired && (
          <p className="rounded-2xl border border-line-strong px-4 py-3 text-sm">
            <span className="font-semibold">This ball already has both angles.</span>{" "}
            <Link href={`/angles?a=${paired.a}&b=${paired.b}`} className="underline underline-offset-4">See both angles together</Link>
          </p>
        )}

        <div className="space-y-3">
          {/* A computer has no camera to film a batter with: there, choosing (or dropping) a video is the way in. */}
          <button type="button" className="btn btn-primary btn-lg w-full pointer-fine:hidden" onClick={() => go({ action: "Agree and open the camera", does: "pick", input: record })}>
            <RecordIcon size={22} />
            Record a shot
          </button>
          <button
            type="button"
            className="btn btn-lg w-full border border-line-strong pointer-fine:border-0 pointer-fine:bg-brand pointer-fine:text-brand-fg pointer-fine:hover:bg-brand-hover"
            onClick={() => go({ action: "Agree and choose a video", does: "pick", input: upload })}
          >
            <Upload size={22} />
            Upload a video
          </button>
          <p className="hidden text-center text-sm text-fg-subtle pointer-fine:block">or drop it here</p>
          <p className="flex items-center justify-center gap-2 pt-1 text-sm text-fg-muted">
            <Lock size={16} className="shrink-0" />
            Checked on this device. Never uploaded.
          </p>
          {!pair && (
            <p className="text-center text-sm">
              <Link href="/sample/valid_ffd" prefetch={false} className="inline-flex min-h-11 items-center underline underline-offset-4">No video yet? See a sample answer</Link>
            </p>
          )}
        </div>

        {input(upload, VIDEO_ACCEPT)}
        {input(photos, "image/*,.heic,.heif", { multiple: true })}
        {input(record, "video/*", { capture: "environment" })}
        {input(snap, "image/*", { capture: "environment" })}

        <div className="border-t border-line">
          {!pair && (
            <Fold title="Other ways" hint="Photos, camera guides, two angles">
              <ul className="space-y-1">
                <Way title="Check photos" note="Up to 12. A photo shows a position, not the timing." onClick={() => go({ action: "Agree and choose photos", does: "pick", input: photos })} />
                <Way title="Take a photo" note="Opens your camera." onClick={() => go({ action: "Agree and open the camera", does: "pick", input: snap })} />
                <Way title="Line up the camera" note="Guides and a level, before you record." onClick={() => go({ action: "Agree and open the camera", does: "open", open: () => setLineUp(true) })} />
                {!paired && <Way title="Two angles of one ball" note="Two phones: one at the side, one in front." onClick={() => go({ action: "Agree", does: "open", open: () => two.onOpen(true) })} />}
              </ul>
            </Fold>
          )}
          <Fold title="Options" hint={`${profile.handedness === "left" ? "Left" : "Right"}-handed. ${shot ? `Checked as a ${named}.` : "Aline finds which defence it is."}`}>
            <div className="space-y-7">
              <ShotChooser value={shot} onChange={onShot} />
              <AnalysisOptions profile={profile} onChange={onProfile} />
            </div>
          </Fold>
          <Fold title="How to film" hint="From the side, 6 to 8 metres away">
            <PitchGuide />
            <p className="mt-4 text-sm text-fg-muted">Slow motion, if the phone has it, times the shot best.</p>
          </Fold>
        </div>
      </CheckIntro>
      {lineUp && <CameraLineUp onClose={() => setLineUp(false)} onFiles={(files) => take(files)} />}
      {sheet}
    </div>
  );
}
