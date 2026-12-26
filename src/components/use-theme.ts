"use client";
// Which of the two themes the page is in, for the few things that are drawn rather than styled: they are drawn
// again when it is changed (components/theme-toggle.tsx).

import { useSyncExternalStore } from "react";

export type Theme = "dark" | "light";
const CHANGED = "align-theme";

const read = (): Theme => (document.documentElement.dataset.theme === "light" ? "light" : "dark");
const subscribe = (cb: () => void) => {
  window.addEventListener(CHANGED, cb);
  return () => window.removeEventListener(CHANGED, cb);
};
export const themeChanged = () => window.dispatchEvent(new Event(CHANGED));

/** Pages rendered ahead of time start dark, as the site does. */
export const useTheme = (): Theme => useSyncExternalStore(subscribe, read, () => "dark");
