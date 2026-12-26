"use client";
// A report set against the batter's own shot model (/models). Shown only when this device has
// a model. The choice is kept with the analysis; Aline's own result is never changed by it.

import Link from "next/link";
import { valueInWords, type ModelCheck, type PoseModel } from "@/engine/pose-model";
import { Mark } from "./checks";

export function ModelCheckPanel({
  models, modelId, onChoose, check, model, numbers,
}: {
  models: PoseModel[];
  modelId: string | null;
  onChoose: (id: string | null) => void;
  check: ModelCheck | null;
  model: PoseModel | null;
  /** False at the simple reading level: words only. */
  numbers: boolean;
}) {
  return (
    <div className="max-w-3xl space-y-6">
      <label className="block max-w-md">
        <span className="font-semibold">Check this shot against</span>
        <select className="field mt-2" value={modelId ?? ""} onChange={(e) => onChoose(e.target.value || null)}>
          <option value="">Aline&apos;s own ranges</option>
          {models.map((m) => (
            <option key={m.id} value={m.id}>Your model: {m.name}</option>
          ))}
        </select>
      </label>

      {check && model && !check.applied && <p className="text-fg-muted">{check.says}</p>}

      {check && model && check.applied && (
        <>
          <p>
            {check.matched} of {check.compared} checks match, read from {check.plane === "side" ? "the side" : "the bowler's end"}. Aline decided the shot; your model decides what right looks like.
          </p>
          {check.moments.map((m) => (
            <section key={m.id}>
              <h3 className="font-semibold">
                {m.label}: {m.matched} of {m.compared} match
              </h3>
              <ul className="mt-2 divide-y divide-line border-y border-line">
                {m.rows.map((r) => (
                  <li key={r.id} className="flex items-start gap-3.5 py-3">
                    <Mark ok={r.within} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{r.label}</span>
                      <span className="block text-sm text-fg-muted">
                        {r.within === null ? "Not seen by this camera" : r.within ? "Matches" : `${r.reads![0]!.toUpperCase()}${r.reads!.slice(1)} than your model`}
                        {numbers && r.within !== null && `: ${valueInWords(r, r.yours, model.heightCm)}, your model ${valueInWords(r, r.model, model.heightCm)}`}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="text-sm text-fg-muted">
            A check matches within {model.tolerance.angleDeg}° for an angle and {Math.round(model.tolerance.offset * 100)}% of the batter&apos;s height for a distance: the model&apos;s own setting.
          </p>
        </>
      )}
      <Link href={model ? `/models/edit?m=${model.id}` : "/models"} className="btn btn-ghost">{model ? "Open this model" : "Your shot models"}</Link>
    </div>
  );
}
