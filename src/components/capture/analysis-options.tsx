"use client";

import { Fold } from "@/components/common/fold";
import { Pills } from "@/components/common/pills";
import { ModelChoice } from "../model/model-choice";
import { AgeChoice, HandChoice } from "./before-first";
import { ANALYSIS_LEVELS, FOCUS_AREAS, type FocusAreaId, type LocalProfile } from "@/lib/store";

/** The level a report is written at: the words and how many checks it lists first, never the measurement. Not asked under 13, whose report is always the plainest. */
export function LevelChoice({ value, onChange }: { value: LocalProfile["level"]; onChange: (level: NonNullable<LocalProfile["level"]>) => void }) {
  return (
    <div>
      <Pills label="How much detail?" options={ANALYSIS_LEVELS} value={value} onChange={onChange} />
      <p className="mt-2 text-sm text-fg-muted" aria-live="polite">
        {ANALYSIS_LEVELS.find((l) => l.id === value)?.says ?? "Not chosen: the words follow the age."} The measuring is the same.
      </p>
    </div>
  );
}

/**
 * What a batter can set before a check. All of it optional, none of it changes what is measured:
 * how they bat, the words of the report, the areas it lists first, and their own shot model.
 */
export function AnalysisOptions({ profile, onChange }: { profile: LocalProfile; onChange: (next: LocalProfile) => void }) {
  const picked = new Set<FocusAreaId>(profile.focusAreas ?? []);
  const toggle = (id: FocusAreaId) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange({ ...profile, focusAreas: FOCUS_AREAS.map((a) => a.id).filter((a) => next.has(a)) });
  };
  return (
    <>
      <HandChoice value={profile.handedness} onChange={(handedness) => onChange({ ...profile, handedness })} />
      <AgeChoice value={profile.ageBand} onChange={(ageBand) => onChange({ ...profile, ageBand })} />
      {profile.ageBand !== "u13" && <LevelChoice value={profile.level} onChange={(level) => onChange({ ...profile, level })} />}
      <Fold title="Focus areas" hint={picked.size ? `${picked.size} chosen: your report lists these first` : "What your report lists first"}>
        <ul className="flex flex-wrap gap-2">
          {FOCUS_AREAS.map((a) => (
            <li key={a.id}>
              <button type="button" aria-pressed={picked.has(a.id)} onClick={() => toggle(a.id)} className={`pill ${picked.has(a.id) ? "pill-on" : ""}`}>
                {a.label}
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-fg-subtle">Everything is still checked, and a bigger fault elsewhere is still shown.</p>
      </Fold>
      <ModelChoice />
    </>
  );
}
