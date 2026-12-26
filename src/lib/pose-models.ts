"use client";
// The shot models a person has made (/models), kept on this device, and the one they chose to
// be checked against. Small (a few kilobytes each), so they live in localStorage beside the
// profile. Nothing here is sent anywhere. Where a new one starts: pose-starters.ts.

import { POSE_MODEL_SCHEMA, inHands, type MomentId, type Pose, type PoseModel } from "@/engine/pose-model";
import { keep, recall } from "./keep";

const KEY = "align.pose-models";
const CHOSEN = "align.pose-model.chosen";

export const newId = () => `pm_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const valid = (m: unknown): m is PoseModel =>
  !!m && typeof m === "object" && (m as PoseModel).schema === POSE_MODEL_SCHEMA && typeof (m as PoseModel).id === "string" && !!(m as PoseModel).moments?.contact;

/** With both hands on its bat, as every figure holds one now: a model saved before 2026-12-26 was held another way. */
const held = (m: PoseModel): PoseModel => ({ ...m, moments: Object.fromEntries(Object.entries(m.moments).map(([k, p]) => [k as MomentId, inHands(p as Pose)])) as PoseModel["moments"] });

export function listModels(): PoseModel[] {
  if (typeof window === "undefined") return [];
  try {
    const all = JSON.parse(recall(KEY) ?? "[]") as unknown[];
    return Array.isArray(all) ? all.filter(valid).map(held).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) : [];
  } catch {
    return [];
  }
}
export const getModel = (id: string | null | undefined): PoseModel | null => (id ? listModels().find((m) => m.id === id) ?? null : null);

export function saveModel(model: PoseModel): PoseModel {
  const saved = { ...model, updatedAt: new Date().toISOString() };
  keep(KEY, JSON.stringify([saved, ...listModels().filter((m) => m.id !== model.id)]));
  return saved;
}
/** The passcode asked before a model is deleted (the owner's choice, 2026-11-17). A guard
 *  against deleting by mistake, not security: the models are on this device only. */
export const DELETE_PASSCODE = "1000";
export const passcodeOk = (typed: string) => typed.trim() === DELETE_PASSCODE;

export function deleteModel(id: string) {
  keep(KEY, JSON.stringify(listModels().filter((m) => m.id !== id)));
  if (chosenModelId() === id) chooseModel(null);
}

/** The model new checks are set against; null: Aline's own. */
export function chosenModelId(): string | null {
  if (typeof window === "undefined") return null;
  const id = recall(CHOSEN);
  return id && listModels().some((m) => m.id === id) ? id : null;
}
export const chooseModel = (id: string | null) => keep(CHOSEN, id);

export function forgetModels() {
  keep(KEY, null);
  keep(CHOSEN, null);
}
