"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Pills } from "@/components/common/pills";
import { openSheet } from "@/lib/open-sheet";
import { AGE_BANDS, isMinor, type LocalProfile } from "@/lib/store";

const HANDS = [
  { id: "right", label: "Right-handed" },
  { id: "left", label: "Left-handed" },
] as const;

/** Optional, and says why it is asked. Whoever holds the phone at a check may not be the batter; `mine` on the batter's own profile. */
export function AgeChoice({ value, onChange, mine }: { value: LocalProfile["ageBand"]; onChange: (age: LocalProfile["ageBand"]) => void; mine?: boolean }) {
  return (
    <Pills
      label={mine ? "Your age" : "Age"}
      hint={mine ? "(so the pictures and words suit you)" : "(so the pictures and words suit them)"}
      options={[...AGE_BANDS, { id: "none", label: "Rather not say" } as const]}
      value={value ?? "none"}
      onChange={(id) => onChange(id === "none" ? null : id)}
      columns={3}
    />
  );
}

export function HandChoice({ value, onChange, mine }: { value: LocalProfile["handedness"] | null; onChange: (hand: LocalProfile["handedness"]) => void; mine?: boolean }) {
  return <Pills label={mine ? "How do you bat?" : "How do they bat?"} options={HANDS} value={value} onChange={onChange} />;
}

/**
 * Asked once, when the first shot is added, instead of a form on the way in: which way the batter
 * stands (read as the wrong hand, their front and back foot swap in every measure), their age if
 * they want the words to suit it, and a clear yes to reading their movement on this device.
 * Under 18, whether a parent agreed is asked again on each visit, as it was before.
 */
export function BeforeFirst({ profile, action, onAgree, onClose }: { profile: LocalProfile; action: string; onAgree: (next: LocalProfile) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const first = !profile.consentProcessing;
  const [hand, setHand] = useState<LocalProfile["handedness"] | null>(first ? null : profile.handedness);
  const [age, setAge] = useState(profile.ageBand);
  const [parent, setParent] = useState(false);
  const minor = isMinor(age);

  useEffect(() => openSheet(dialog.current), []);

  return (
    <dialog ref={dialog} className="hold-sheet" aria-labelledby="before-h" onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
      <form
        className="mx-auto flex max-h-[88dvh] w-full max-w-xl flex-col gap-6 overflow-y-auto p-5 pt-6 sm:p-7"
        onSubmit={(e) => {
          e.preventDefault();
          if (!hand || (minor && !parent)) return;
          // Closed first: the file picker belongs to the page behind this sheet.
          dialog.current?.close();
          onAgree({ ...profile, handedness: hand, ageBand: age, consentProcessing: true });
        }}
      >
        <h2 id="before-h" className="display text-[min(1.75rem,12.5vw)]">{first ? "First, the batter" : "Before we start"}</h2>
        {first && (
          <>
            <HandChoice value={hand} onChange={setHand} />
            <AgeChoice value={age} onChange={setAge} />
          </>
        )}
        {minor && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <input type="checkbox" className="h-6 w-6 shrink-0 accent-[var(--color-brand)]" checked={parent} onChange={(e) => setParent(e.target.checked)} />
            <span>A parent or guardian has agreed to this.</span>
          </label>
        )}
        <div className="space-y-3">
          <p className="text-fg-muted">
            Aline reads the batter&apos;s movement on this device. The video never leaves it. <Link href="/privacy" className="underline underline-offset-4">Privacy</Link>
          </p>
          <button type="submit" className="btn btn-primary btn-lg w-full" disabled={!hand || (minor && !parent)}>
            {action}
          </button>
          <button type="button" className="btn btn-quiet w-full" onClick={() => dialog.current?.close()}>
            Not now
          </button>
        </div>
      </form>
    </dialog>
  );
}
