"use client";
// Shot models (/models): a person's own picture of a correct shot, joint by joint. This page
// lists the ones on this device and says which one new checks are set against, starts a new one,
// and reads one back from its text.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MOMENTS, type ModelAngles, type PoseModel } from "@/engine/pose-model";
import type { Handedness, TargetShot } from "@/engine/types";
import { chooseModel, chosenModelId, listModels, saveModel } from "@/lib/pose-models";
import { importModel, newModel } from "@/lib/pose-starters";
import { SHOT_NAME } from "@/lib/shot-words";
import { loadProfile } from "@/lib/store";
import { Fold } from "../common/fold";
import { Pills } from "../common/pills";
import { DeleteModel } from "./delete-model";

const SHOTS: ReadonlyArray<{ id: TargetShot; label: string }> = [
  { id: "front_foot_defence", label: "Front foot" },
  { id: "back_foot_defence", label: "Back foot" },
];
const SIDES: ReadonlyArray<{ id: Handedness; label: string }> = [
  { id: "right", label: "Right-handed" },
  { id: "left", label: "Left-handed" },
];
const ANGLES: ReadonlyArray<{ id: ModelAngles; label: string; says: string }> = [
  { id: "both", label: "Both", says: "Checked against clips filmed from either place." },
  { id: "side", label: "Side", says: "Checked against clips filmed from the side only." },
  { id: "front", label: "Front", says: "Checked against clips filmed along the pitch only." },
];

export function ModelsPage() {
  const router = useRouter();
  const [models, setModels] = useState<PoseModel[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [mode, setMode] = useState<"list" | "new" | "import">("list");
  const [name, setName] = useState("");
  const [shot, setShot] = useState<TargetShot>("front_foot_defence");
  const [side, setSide] = useState<Handedness>("right");
  const [angles, setAngles] = useState<ModelAngles>("both");
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    // The models live in this browser: read them once it is there.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setModels(listModels());
    setChosen(chosenModelId());
    setSide(loadProfile().handedness);
  }, []);

  const use = (id: string | null) => {
    chooseModel(id);
    setChosen(id);
  };
  const usual = `My ${SHOT_NAME[shot].toLowerCase()}`;

  if (mode === "new")
    return (
      <Screen title="New model">
        <form
          className="mt-7 space-y-7"
          onSubmit={(e) => {
            e.preventDefault();
            const m = saveModel(newModel({ name: name || usual, shot, battingSide: side, angles, heightCm: loadProfile().heightCm ?? null }));
            router.push(`/models/edit?m=${m.id}`);
          }}
        >
          <Pills label="Which defence?" options={SHOTS} value={shot} onChange={setShot} />
          <Pills label="For a batter who bats" options={SIDES} value={side} onChange={setSide} />
          <div>
            <Pills label="Place the joints from" options={ANGLES} value={angles} onChange={setAngles} />
            <p className="mt-2 text-sm text-fg-muted" aria-live="polite">{ANGLES.find((a) => a.id === angles)!.says}</p>
          </div>
          <label className="block">
            <span className="text-sm font-semibold">Name</span>
            <input className="field mt-1.5" value={name} maxLength={80} placeholder={usual} onChange={(e) => setName(e.target.value)} />
          </label>
          <p className="text-fg-muted">It starts from a real batter&apos;s movement at contact, for you to move.</p>
          <div className="flex flex-wrap gap-3">
            <button className="btn btn-primary btn-lg">Start placing joints</button>
            <button type="button" className="btn btn-ghost btn-lg" onClick={() => setMode("list")}>Cancel</button>
          </div>
        </form>
      </Screen>
    );

  if (mode === "import")
    return (
      <Screen title="Model from text">
        <form
          className="mt-7 space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            const r = importModel(text);
            if (!r.ok) return setProblem(r.problem);
            router.push(`/models/edit?m=${r.model.id}`);
          }}
        >
          <label className="block">
            <span className="text-sm font-semibold">Paste what &ldquo;As text&rdquo; gave you</span>
            <textarea className="field num mt-1.5 h-56" value={text} onChange={(e) => { setText(e.target.value); setProblem(null); }} />
          </label>
          {problem && <p role="alert" className="text-bad">{problem}</p>}
          <div className="flex flex-wrap gap-3">
            <button className="btn btn-primary btn-lg" disabled={!text.trim()}>Rebuild the model</button>
            <button type="button" className="btn btn-ghost btn-lg" onClick={() => setMode("list")}>Cancel</button>
          </div>
        </form>
      </Screen>
    );

  return (
    <Screen title="Shot models">
      <p className="mt-3 text-lg text-fg-muted">Your own picture of a correct shot. Place each joint, then check your shots against it.</p>
      <div className="mt-7 flex flex-wrap gap-3">
        <button type="button" className="btn btn-primary btn-lg" onClick={() => setMode("new")}>New model</button>
        <button type="button" className="btn btn-ghost btn-lg" onClick={() => { setMode("import"); setProblem(null); }}>From text</button>
      </div>

      {!!models?.length && (
        <section aria-labelledby="mine-h" className="mt-11">
          <h2 id="mine-h" className="display text-2xl sm:text-3xl">On this device</h2>
          <div className="mt-3 border-t border-line">
            {models.map((m) => {
              const placed = MOMENTS.filter((x) => m.moments[x.id]).length;
              return (
                <Fold key={m.id} as="h3" title={m.name} hint={chosen === m.id ? <span className="font-medium text-brand">Your shots are checked against it</span> : `${SHOT_NAME[m.shot]}, ${m.battingSide}-handed`}>
                  <p className="text-fg-muted">
                    {SHOT_NAME[m.shot]}, {m.battingSide}-handed. Placed from {m.angles === "both" ? "the side and the front" : `the ${m.angles} only`}, at {placed === 1 ? "contact" : `${placed} moments`}.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <Link href={`/models/edit?m=${m.id}`} className="btn btn-primary">Open</Link>
                    <button type="button" className="btn btn-ghost" onClick={() => use(chosen === m.id ? null : m.id)}>{chosen === m.id ? "Stop using it" : "Check my shots against it"}</button>
                    <DeleteModel id={m.id} name={m.name} onDeleted={() => { setModels(listModels()); setChosen(chosenModelId()); }} />
                  </div>
                </Fold>
              );
            })}
          </div>
        </section>
      )}

      {/* Comes with the models above it, so nothing on the page moves when they are read. */}
      <div className={`mt-11 border-t border-line ${models ? "" : "invisible"}`}>
        <Fold as="h2" title="How a model is used" hint="What it checks, and what it never decides">
          <ul className="space-y-3 text-fg-muted">
            <li>Aline still decides which shot was played. Your model is set against it only once the shot is confirmed.</li>
            <li>A clip is compared on what one camera can read: where the head, shoulder, knee and hands sit over the feet, how the knees bend, how the body leans.</li>
            <li>It is used only for the side it was made for, never turned round for the other one.</li>
            <li>It stays on this device. As text, you can keep it or send it.</li>
          </ul>
        </Fold>
        <Link href="/models/motion" className="mt-px flex min-h-[4.25rem] items-center border-b border-line font-semibold hover:bg-tint">See whole shots in motion</Link>
      </div>
    </Screen>
  );
}

const Screen = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="mx-auto max-w-2xl px-4 pb-14 pt-6 sm:px-6 sm:pt-10">
    <h1 className="display text-title sm:text-5xl">{title}</h1>
    {children}
  </div>
);
