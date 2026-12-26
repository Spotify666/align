"use client";
// The shot-model editor (/models/edit): place each joint for the moments that matter, read the
// measures the pose gives as it changes, say why it is right, save it, and take it away as text.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  HANDLE_LABEL, MOMENTS, SEGMENT_LABEL, STRICTNESS,
  dragHandle, ground, handlePoint, handlesOf, measuresOf, modelToText, pelvisOf, planesOf, segments, valueInWords, withSegments, withoutBat,
  type Handle, type MomentId, type Pose, type PoseModel, type Segments, type V3,
} from "@/engine/pose-model";
import { chooseModel, chosenModelId, saveModel, starterPose, withStarterBat } from "@/lib/pose-models";
import { DeleteModel } from "./delete-model";
import { figureFile, type TracedFigure, type TracedMoment } from "@/lib/traced-figure";
import { SHOT_NAME } from "@/lib/shot-words";
import { loadProfile } from "@/lib/store";
import { Fold } from "../common/fold";
import { Hold } from "../common/hold";
import { Pills } from "../common/pills";
import { Chevron, Download } from "../icons";
import { PoseCanvas, VIEWS, drawingPlane, type View } from "./pose-canvas";

const PLACED_MOMENTS: ReadonlyArray<{ id: MomentId; label: string }> = [
  { id: "contact", label: "Contact" },
  { id: "foot_down", label: "Foot down" },
  { id: "backlift", label: "Backlift" },
];
const AXIS = [
  { i: 0, label: "Forward", says: "to the bowler" },
  { i: 1, label: "Up", says: "off the ground" },
  { i: 2, label: "Across", says: "to the off side" },
] as const;

type ViewKey = "side" | "front" | "round";
const VIEW_NAMES: ReadonlyArray<{ id: ViewKey; label: string }> = [
  { id: "side", label: "Side" },
  { id: "front", label: "Front" },
  { id: "round", label: "3D" },
];
const FIGURES = [
  { id: "mannequin", label: "Mannequin" },
  { id: "traced", label: "Traced batter" },
] as const;

/** A length in the person's units: centimetres when their height is known, else a share of it. */
function useUnits(heightCm: number | null) {
  return useMemo(() => {
    const cm = heightCm !== null;
    return {
      cm,
      unit: cm ? "cm" : "% of height",
      show: (v: number) => (cm ? Math.round(v * heightCm! * 10) / 10 : Math.round(v * 1000) / 10),
      read: (n: number) => (cm ? n / heightCm! : n / 100),
      step: cm ? 0.5 : 0.3,
    };
  }, [heightCm]);
}

export function ModelEditor({ initial }: { initial: PoseModel }) {
  const router = useRouter();
  const [model, setModel] = useState(initial);
  const [moment, setMoment] = useState<MomentId>("contact");
  const angles = planesOf(model.angles);
  const [viewKey, setViewKey] = useState<ViewKey>(angles.includes("side") ? "side" : "front");
  const [view, setView] = useState<View>(VIEWS[angles.includes("side") ? "side" : "front"]);
  const [selected, setSelected] = useState<Handle | null>("pelvis");
  // What the joints sit on: a 3D mannequin (the owner's pick, 2026-11-17), or the traced batter's line art.
  const [figure, setFigure] = useState<"mannequin" | "traced">("mannequin");
  const [saved, setSaved] = useState(true);
  const [asText, setAsText] = useState(false);
  const [copied, setCopied] = useState(false);
  const [uses, setUses] = useState(() => chosenModelId() === initial.id);
  const undo = useRef<PoseModel["moments"][]>([]);
  const [undoable, setUndoable] = useState(0);
  const before = useRef<PoseModel["moments"] | null>(null);
  const units = useUnits(model.heightCm);
  // The traced batter for each view this model is placed in (a right-hander's clips only), fetched once.
  const [figures, setFigures] = useState<Partial<Record<"side" | "front", TracedFigure>>>({});
  useEffect(() => {
    let live = true;
    for (const plane of planesOf(initial.angles)) {
      const source = figureFile(initial.shot, plane, initial.battingSide);
      if (!source) continue;
      fetch(source.file)
        .then((r) => (r.ok ? (r.json() as Promise<TracedFigure>) : null))
        .then((f) => f && live && setFigures((was) => ({ ...was, [plane]: f })))
        .catch(() => {});
    }
    return () => {
      live = false;
    };
  }, [initial.angles, initial.shot, initial.battingSide]);
  // The tracing at this moment from each side, and the one this view shows (the nearer side).
  const drawings = useMemo(
    () => Object.fromEntries((["side", "front"] as const).flatMap((p) => (figures[p]?.moments[moment] ? [[p, figures[p]!.moments[moment]!]] : []))) as Partial<Record<"side" | "front", TracedMoment>>,
    [figures, moment],
  );
  const startPose = useMemo(() => starterPose(initial.shot, moment), [initial.shot, moment]);
  const shown = drawingPlane(view);
  const drawing = drawings[shown] ?? null;
  const borrowed = drawing ? figureFile(model.shot, shown, model.battingSide)?.from !== model.shot : false;

  const pose = model.moments[moment] ?? model.moments.contact;
  const has = !!model.moments[moment];
  const hasBat = !!model.moments.contact.bat_toe;
  /** A new moment's pose, holding a bat when the model has one. */
  const start = (p: Pose, id: MomentId) => (hasBat && !p.bat_toe ? withStarterBat(p, model.shot, id) : p);
  const toggleBat = () => {
    remember(model.moments);
    const next = Object.fromEntries(
      Object.entries(model.moments).map(([id, p]) => [id, hasBat ? withoutBat(p as Pose) : withStarterBat(p as Pose, model.shot, id as MomentId)]),
    ) as PoseModel["moments"];
    change({ moments: next });
    if (hasBat && selected === "bat_toe") setSelected(null);
    if (!hasBat) setSelected("bat_toe");
  };
  const centre = useMemo(() => {
    const c = pelvisOf(model.moments.contact);
    return [c[0], c[2]] as const;
    // The picture stays put while a joint is dragged: only another model's contact pose moves it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.id]);

  const change = (patch: Partial<PoseModel>) => {
    setModel((m) => ({ ...m, ...patch }));
    setSaved(false);
  };
  const remember = (was: PoseModel["moments"]) => {
    undo.current = [...undo.current.slice(-29), was];
    setUndoable(undo.current.length);
  };
  const setPose = (next: Pose, record = true) => {
    if (record) remember(model.moments);
    change({ moments: { ...model.moments, [moment]: next } });
  };
  const onDrag = (h: Handle, target: V3) => {
    if (!before.current) before.current = model.moments;
    const from = before.current[moment] ?? before.current.contact;
    setModel((m) => ({ ...m, moments: { ...m.moments, [moment]: dragHandle(from, h, target) } }));
    setSaved(false);
  };
  const onDragEnd = () => {
    if (before.current) remember(before.current);
    before.current = null;
  };

  const pickView = (k: ViewKey) => {
    setViewKey(k);
    setView(VIEWS[k]);
  };
  const point = selected ? handlePoint(pose, selected) : null;
  const nudge = (axis: 0 | 1 | 2, value: number) => {
    if (!selected || !point || !Number.isFinite(value)) return;
    const t: [number, number, number] = [point[0], point[1], point[2]];
    t[axis] = units.read(value);
    setPose(dragHandle(pose, selected, t));
  };

  const measures = measuresOf(pose, model.angles);
  const seg = segments(model.moments.contact);
  const profile = typeof window === "undefined" ? null : loadProfile();
  const body = profile?.body;
  const mine: Partial<Segments> | null =
    profile?.heightCm && body && (body.upperArmCm || body.forearmCm || body.shoulderWidthCm || body.legLengthCm)
      ? {
          ...(body.upperArmCm ? { upperArm: body.upperArmCm / profile.heightCm } : {}),
          ...(body.forearmCm ? { forearm: body.forearmCm / profile.heightCm } : {}),
          ...(body.shoulderWidthCm ? { shoulderWidth: body.shoulderWidthCm / profile.heightCm } : {}),
          // Leg length is hip to floor: the thigh and shin share it as they do now, less the ankle's height.
          ...(body.legLengthCm
            ? (() => {
                const leg = Math.max(body.legLengthCm / profile.heightCm - 0.04, 0.3);
                const k = leg / (seg.thigh + seg.shin);
                return { thigh: seg.thigh * k, shin: seg.shin * k };
              })()
            : {}),
        }
      : null;

  const save = () => {
    const s = saveModel(model);
    setModel(s);
    setSaved(true);
  };
  const strict = STRICTNESS.find((s) => s.angleDeg === model.tolerance.angleDeg && s.offset === model.tolerance.offset)?.id ?? null;
  const text = asText ? modelToText(model) : null;
  const fileName = `${model.name.replace(/[^\w-]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "shot-model"}.json`;

  const momentName = MOMENTS.find((m) => m.id === moment)!.label;
  /** What the drawing is, said in words: only where it isn't plain from the picture. */
  const drawn =
    figure === "mannequin"
      ? null
      : drawing
        ? borrowed
          ? "Traced from a real back-foot defence: no front-foot one has been filmed from here yet."
          : `Traced from a real batter's clip, filmed from ${shown === "side" ? "the side" : "the bowler's end"}.`
        : model.battingSide === "left"
          ? "Joints only: no left-hander has been filmed yet, and a right-hander is never turned round."
          : has
            ? "Joints only: this moment hasn't been traced from here yet."
            : null;

  return (
    <div className="mx-auto max-w-6xl px-4 pb-14 pt-2 sm:px-6 sm:pt-6">
      <Link href="/models" className="-ml-1 inline-flex min-h-11 items-center gap-1 pr-2 text-fg-muted hover:text-fg">
        <Chevron size={18} className="rotate-180" /> Shot models
      </Link>
      <h1 className="sr-only">Shot model: {model.name}</h1>
      <label className="mt-1 block">
        <span className="sr-only">Model name</span>
        <input className="display min-h-12 w-full border-b border-line bg-transparent pb-1 text-3xl focus:border-brand sm:text-4xl" value={model.name} maxLength={80} onChange={(e) => change({ name: e.target.value })} />
      </label>

      <div className="mt-6 grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,27rem)_1fr]">
        <section aria-label="The figure" className="min-w-0 space-y-4">
          <Pills label="Moment" labelHidden options={PLACED_MOMENTS} value={moment} onChange={setMoment} />

          <div className="panel overflow-hidden">
            {has ? (
              <PoseCanvas
                pose={pose}
                side={model.battingSide}
                view={view}
                centre={centre}
                selected={selected}
                onSelect={setSelected}
                onDrag={onDrag}
                onDragEnd={onDragEnd}
                onOrbit={model.angles === "both" ? (v) => { setView(v); setViewKey("round"); } : undefined}
                ghost={moment === "contact" ? null : model.moments.contact}
                drawings={drawings}
                figure={figure}
                start={startPose}
                label={`${momentName}: the figure. Drag a joint to place it.`}
              />
            ) : (
              <div className="space-y-4 p-5">
                <p>Not in your model yet. Only contact has to be.</p>
                <div className="flex flex-wrap gap-3">
                  <button type="button" className="btn btn-primary" onClick={() => setPose(start(starterPose(model.shot, moment), moment))}>Add it from a real batter</button>
                  <button type="button" className="btn btn-ghost" onClick={() => setPose(model.moments.contact)}>Add it from your contact</button>
                </div>
              </div>
            )}
          </div>

          {/* Undo beside the views where they fit in one row, under them where they don't. */}
          <div className="flex flex-wrap items-start gap-2">
            <div className="min-w-0 flex-[1_1_17.2rem]">
              <Pills label="View" labelHidden options={VIEW_NAMES.filter((v) => (v.id === "round" ? model.angles === "both" : angles.includes(v.id)))} value={viewKey} onChange={pickView} />
            </div>
            <button type="button" className="btn btn-ghost" disabled={!undoable}
              onClick={() => {
                const was = undo.current.pop();
                setUndoable(undo.current.length);
                if (was) change({ moments: was });
              }}>
              Undo
            </button>
          </div>
          <p className="text-fg-muted">
            <Hold
              more={
                <>
                  <p>
                    {model.angles === "both"
                      ? "From the side a joint moves along the pitch and up; from the front, across and up. In 3D, drag the background to turn the figure."
                      : `This model is placed from the ${model.angles} only, so it is checked only against clips filmed from there.`}{" "}
                    Bones keep their length. {moment !== "contact" && has ? "The dotted figure is your contact pose." : ""}
                  </p>
                  {hasBat && <p>The bat stays in both hands. Move a hand and the bat goes with it; drag its toe to set its angle. It is checked only on clips where the bat was followed.</p>}
                  {model.shot === "front_foot_defence" && <p>The starting pose was filmed by one camera from the side, so how far each joint sits across the pitch is an estimate.</p>}
                </>
              }
            >
              {hasBat ? "Drag a joint, or the end of the bat" : "Drag a joint to place it"}
            </Hold>
          </p>
          {drawn && <p className="text-sm text-fg-subtle">{drawn}</p>}
        </section>

        <div className="min-w-0">
          <label className="block">
            <span className="font-semibold">Why is this right?</span>
            <textarea className="field mt-2 min-h-24" maxLength={2000} placeholder="In your own words" value={model.note} onChange={(e) => change({ note: e.target.value })} />
          </label>

          <label className="mt-5 flex cursor-pointer items-start gap-3">
            <input type="checkbox" className="mt-0.5 h-6 w-6 shrink-0 accent-brand" checked={uses}
              onChange={(e) => {
                if (e.target.checked) saveModel(model);
                chooseModel(e.target.checked ? model.id : null);
                setUses(e.target.checked);
                if (e.target.checked) setSaved(true);
              }} />
            <span>
              <span className="font-medium">Check my shots against this</span>
              <span className="block text-sm text-fg-muted">Once Aline confirms a {SHOT_NAME[model.shot].toLowerCase()}, its report uses this model.</span>
            </span>
          </label>

          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
            <button type="button" className="btn btn-primary btn-lg" onClick={save} disabled={saved}>{saved ? "Saved" : "Save model"}</button>
            <p className="text-fg-muted" role="status">{saved ? "Kept on this device" : "Not saved yet"}</p>
          </div>

          <div className="mt-8 border-t border-line">
            <Fold as="h2" title="Figure and bat" hint={`${figure === "mannequin" ? "Built from your joints" : "A traced batter"}, ${hasBat ? "with a bat" : "no bat"}`}>
              <div className="space-y-6">
                <Pills label="Drawn as" options={FIGURES} value={figure} onChange={setFigure} />
                <label className="flex min-h-12 cursor-pointer items-center gap-3">
                  <input type="checkbox" className="h-6 w-6 shrink-0 accent-brand" checked={hasBat} onChange={toggleBat} />
                  <span className="font-medium">Holding a bat</span>
                </label>
                <label className="block max-w-56">
                  <span className="text-sm font-semibold">Their height</span> <span className="text-sm text-fg-subtle">(cm, optional)</span>
                  <input className="field num mt-1.5" type="number" inputMode="numeric" min={90} max={230} value={model.heightCm ?? ""}
                    onChange={(e) => change({ heightCm: e.target.value && Number(e.target.value) >= 90 && Number(e.target.value) <= 230 ? Number(e.target.value) : null })} />
                </label>
                <Numbers rows={(Object.keys(seg) as Array<keyof Segments>).map((k) => [SEGMENT_LABEL[k], units.cm ? `${units.show(seg[k])} cm` : `${Math.round(seg[k] * 1000) / 10}%`])} />
                <div className="flex flex-wrap gap-3">
                  {mine ? (
                    <button type="button" className="btn btn-ghost"
                      onClick={() => {
                        remember(model.moments);
                        const next = Object.fromEntries(Object.entries(model.moments).map(([id, p]) => [id, withSegments(p as Pose, mine)])) as PoseModel["moments"];
                        change({ moments: next, heightCm: model.heightCm ?? profile?.heightCm ?? null });
                      }}>
                      Use my body measurements
                    </button>
                  ) : (
                    <Link href="/profile" className="btn btn-ghost">Add my body measurements</Link>
                  )}
                  <button type="button" className="btn btn-ghost" onClick={() => setPose(start(ground(starterPose(model.shot, moment)), moment))}>Start this moment again</button>
                  {has && moment !== "contact" && (
                    <button type="button" className="btn btn-ghost"
                      onClick={() => {
                        remember(model.moments);
                        const rest = { ...model.moments };
                        delete rest[moment];
                        change({ moments: rest as PoseModel["moments"] });
                      }}>
                      Leave this moment out
                    </button>
                  )}
                </div>
              </div>
            </Fold>

            {has && (
              <Fold as="h2" title="Type a joint's place" hint={selected ? HANDLE_LABEL[selected] : "Instead of dragging it"}>
                <label className="block">
                  <span className="text-sm font-semibold">Joint</span>
                  <select className="field mt-1.5" value={selected ?? ""} onChange={(e) => setSelected((e.target.value || null) as Handle | null)}>
                    <option value="">Choose one</option>
                    {handlesOf(pose).map((h) => <option key={h} value={h}>{HANDLE_LABEL[h]}</option>)}
                  </select>
                </label>
                {point && (
                  <div className="mt-4 grid grid-cols-3 gap-3 big:grid-cols-1">
                    {AXIS.filter((a) => (a.i === 0 ? model.angles !== "front" : a.i === 2 ? model.angles !== "side" : true)).map((a) => (
                      <label key={a.label}>
                        <span className="text-sm font-semibold">{a.label}</span>
                        <input className="field num mt-1.5" type="number" inputMode="decimal" step={units.step} value={units.show(point[a.i])} onChange={(e) => nudge(a.i, Number(e.target.value))} />
                        <span className="mt-1 block text-sm text-fg-subtle">{a.says}</span>
                      </label>
                    ))}
                  </div>
                )}
                <p className="mt-4 text-sm text-fg-muted">In {units.cm ? "centimetres" : "hundredths of their height"}, from the ground under the hips at contact. A joint moves only as far as its bones allow.</p>
              </Fold>
            )}

            <Fold as="h2" title="What this pose measures" hint="The numbers a clip is set against">
              <div className="space-y-6">
                {angles.map((plane) => (
                  <section key={plane}>
                    <h3 className="mb-1 text-sm font-semibold">{plane === "side" ? "From the side" : "From the bowler's end"}</h3>
                    <Numbers rows={measures.filter((m) => m.plane === plane).map((m) => [m.label, m.value === null ? "–" : valueInWords(m, m.value, model.heightCm)])} />
                  </section>
                ))}
              </div>
            </Fold>

            <Fold as="h2" title="How close a clip must be" hint={STRICTNESS.find((s) => s.id === strict)?.label ?? "Your own"}>
              <Pills label="How close" labelHidden options={STRICTNESS} value={strict} onChange={(id) => { const s = STRICTNESS.find((x) => x.id === id)!; change({ tolerance: { angleDeg: s.angleDeg, offset: s.offset } }); }} />
              <p className="mt-3 text-fg-muted">
                A check matches within {model.tolerance.angleDeg}° for an angle, and {units.cm ? `${units.show(model.tolerance.offset)} cm` : `${Math.round(model.tolerance.offset * 100)}% of their height`} for a distance.
              </p>
            </Fold>

            <Fold as="h2" title="As text" hint="To keep, send or open on another device" onToggle={(open) => { setAsText(open); setCopied(false); }}>
              {text !== null && (
                <>
                  <textarea className="field num h-64" readOnly value={text} aria-label="The model as text" onFocus={(e) => e.currentTarget.select()} />
                  <div className="mt-4 flex flex-wrap gap-3">
                    <button type="button" className="btn btn-primary"
                      onClick={async () => {
                        const done = await navigator.clipboard?.writeText(text).then(() => true, () => false);
                        setCopied(!!done);
                      }}>
                      {copied ? "Copied" : "Copy"}
                    </button>
                    <a className="btn btn-ghost" download={fileName} href={`data:application/json;charset=utf-8,${encodeURIComponent(text)}`}>
                      <Download size={16} /> Download
                    </a>
                  </div>
                </>
              )}
            </Fold>
          </div>

          <div className="mt-8">
            <DeleteModel id={model.id} name={model.name} onDeleted={() => router.push("/models")} />
          </div>
        </div>
      </div>
    </div>
  );
}

const Numbers = ({ rows }: { rows: Array<readonly [string, string]> }) => (
  <dl className="divide-y divide-line border-y border-line">
    {rows.map(([name, value]) => (
      <div key={name} className="flex items-baseline justify-between gap-x-4 py-2.5 big:flex-wrap">
        <dt className="text-fg-muted">{name}</dt>
        <dd className="num shrink-0 font-medium big:shrink">{value}</dd>
      </div>
    ))}
  </dl>
);
