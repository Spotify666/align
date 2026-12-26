"use client";

import { Pills } from "@/components/common/pills";
import type { TargetShot } from "@/engine/types";

const CHOICES = [
  { id: "either", label: "Aline finds it", note: "Aline works out which defence it is." },
  { id: "front_foot_defence", label: "Front foot", note: "A step forward to a full ball." },
  { id: "back_foot_defence", label: "Back foot", note: "A step back to a short ball." },
] as const;

/**
 * Which shot is being checked. Optional: left to Aline, the recording is checked as a front-foot
 * defence and, when that result itself points there, as a back-foot defence
 * (`engine/identify.ts`). `value` is the shot the batter named, or null.
 */
export function ShotChooser({ value, onChange }: { value: TargetShot | null; onChange: (shot: TargetShot | null) => void }) {
  const id = value ?? "either";
  return (
    <div>
      <Pills label="Which shot?" options={CHOICES} value={id} onChange={(next) => onChange(next === "either" ? null : next)} />
      <p className="mt-2 text-sm text-fg-muted">{CHOICES.find((c) => c.id === id)?.note}</p>
    </div>
  );
}
