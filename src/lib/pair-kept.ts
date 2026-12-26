"use client";
// The pairing this tab is in, kept in the tab's own storage: a reload, a locked phone or leaving the
// page to check a clip doesn't end it. Where a browser refuses to keep anything (some private
// windows), it lasts as long as the app stays open in the tab.

import { useSyncExternalStore } from "react";
import { SESSION_MINUTES } from "./pair";
import { chooseClip, type Pairing } from "./pair-state";

const KEY = "aline.pair";
type Kept = Pairing & { usedAt: number };

let kept: Kept | null | undefined; // undefined: this page hasn't looked yet
let endedThere = false;
const listeners = new Set<() => void>();

function look(): Kept | null {
  if (kept !== undefined) return kept;
  try {
    const k = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Kept | null;
    kept = k && typeof k.ball === "number" ? k : null; // an older release kept another shape
  } catch {
    kept = null;
  }
  return kept;
}
const unused = (k: Kept) => Date.now() - k.usedAt > SESSION_MINUTES * 60_000;

/** The pairing this tab is in, or null: there is none, or nobody has used it for a while. */
export function keptPairing(): Pairing | null {
  const k = look();
  return k && !unused(k) ? k : null;
}
/** Why there is none any more: the other phone ended it, or it wasn't used. */
export const whyOver = (): "ended" | "unused" | null => (endedThere ? "ended" : kept && unused(kept) ? "unused" : null);

/** Kept from now on; null ends it here. `there`: the other phone ended it. */
export function keepPairing(next: Pairing | null, there = false) {
  kept = next && { ...next, usedAt: Date.now() };
  endedThere = !next && there;
  try {
    if (kept) sessionStorage.setItem(KEY, JSON.stringify(kept));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* it lasts as long as the app is open */
  }
  tellPairing();
}
export const tellPairing = () => listeners.forEach((l) => l());

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
/** Undefined until the page is running, null when this tab isn't in a pairing. */
export const useKeptPairing = (): Pairing | null | undefined => useSyncExternalStore(subscribe, keptPairing, () => undefined);

/** A clip was checked for the pairing: it is this phone's clip of the ball. False when there is no pairing any more. */
export function clipForPairing(id: string): boolean {
  const k = keptPairing();
  if (k) keepPairing(chooseClip(k, id));
  return !!k;
}
