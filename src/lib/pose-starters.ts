"use client";
// Where a new shot model starts (/models): the example of its shot (src/engine/fixtures/examples.ts), a real batter's own
// movement, at the moment being placed; the author moves it. Apart from the models themselves (pose-models.ts), so a
// page that only lists or applies them doesn't fetch the movement.

import { exampleMoments, exampleMovement } from "@/engine/fixtures/examples";
import { POSE_MODEL_SCHEMA, STRICTNESS, ground, modelFromText, pelvisOf, placeBat, batDirection, withoutBat, type ModelAngles, type MomentId, type Pose, type PoseModel, type V3 } from "@/engine/pose-model";
import { add, distance, mid, sub } from "@/engine/rig";
import type { Handedness, TargetShot } from "@/engine/types";
import { built } from "./batter-build";
import { newId, saveModel } from "./pose-models";

const AT = { backlift: "backlift_top", foot_down: "foot_down", contact: "contact" } as const satisfies Record<MomentId, string>;

/** The example at a moment on the figure's own bones, its bat in its hands, standing where a model stands: the ground under the hips at contact. */
function example(shot: TargetShot, moment: MomentId): Pose {
  const [movement, when] = [exampleMovement(shot), exampleMoments(shot)];
  const at = (t: number) => built(movement(t)).pose;
  const hips = pelvisOf(at(when.contact));
  const p = at(when[AT[moment]]);
  return ground(Object.fromEntries(Object.entries(p).map(([k, v]) => [k, k === "bat_face" ? v : add(v as V3, [-hips[0], 0, -hips[2]])])) as unknown as Pose);
}
/** The pose a new model starts from at a moment, without a bat. */
export const starterPose = (shot: TargetShot, moment: MomentId): Pose => withoutBat(example(shot, moment));
/** A pose given a bat, held as the example holds it at that moment. */
export function withStarterBat(p: Pose, shot: TargetShot, moment: MomentId): Pose {
  const own = example(shot, moment);
  const arms = ["front_shoulder", "back_shoulder", "front_elbow", "back_elbow", "front_wrist", "back_wrist"] as const;
  if (arms.every((j) => distance(own[j], p[j]) < 1e-6)) return { ...p, bat_handle: own.bat_handle!, bat_toe: own.bat_toe!, bat_face: own.bat_face! };
  const hands = (q: Pose) => mid(q.front_wrist, q.back_wrist);
  return placeBat(p, batDirection(own)!, { handle: add(hands(p), sub(own.bat_handle!, hands(own))), face: own.bat_face });
}

export function newModel(o: { name: string; shot: TargetShot; battingSide: Handedness; angles: ModelAngles; heightCm: number | null }): PoseModel {
  const now = new Date().toISOString();
  return {
    schema: POSE_MODEL_SCHEMA,
    id: newId(),
    name: o.name.trim() || "My model",
    shot: o.shot,
    battingSide: o.battingSide,
    angles: o.angles,
    heightCm: o.heightCm,
    moments: { contact: starterPose(o.shot, "contact") },
    tolerance: { angleDeg: STRICTNESS[1].angleDeg, offset: STRICTNESS[1].offset },
    note: "",
    createdAt: now,
    updatedAt: now,
  };
}

/** Reads a model from its text and saves it as a new one. */
export function importModel(text: string): { ok: true; model: PoseModel } | { ok: false; problem: string } {
  const r = modelFromText(text, starterPose);
  if (!r.ok) return r;
  const now = new Date().toISOString();
  return { ok: true, model: saveModel({ ...r.model, id: newId(), createdAt: now, updatedAt: now }) };
}
