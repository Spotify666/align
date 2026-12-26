"use client";

import { useId, useSyncExternalStore } from "react";
import { DAYLIGHT_BAR } from "@/lib/theme";

// Two honest choices: the dark field Aline is drawn on, and a daylight theme for reading outdoors.
// (There was a third, "System": it never followed the phone, it was always the dark one.)
type Mode = "dark" | "light";
const MODES: ReadonlyArray<[Mode, string]> = [["dark", "Dark"], ["light", "Daylight"]];
const EVENT = "align-theme";

const read = (): Mode => (document.documentElement.dataset.theme === "light" ? "light" : "dark");
const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
};

function apply(m: Mode) {
  document.documentElement.setAttribute("data-theme", m);
  // The browser's own bar round the page: black, as the page says, unless daylight is chosen.
  document.getElementById("bar-colour")?.remove();
  if (m === "light") document.head.prepend(Object.assign(document.createElement("meta"), { id: "bar-colour", name: "theme-color", content: DAYLIGHT_BAR }));
  try {
    localStorage.setItem("align.theme", m);
  } catch {
    /* storage unavailable: choice lasts for this page only */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function ThemeToggle() {
  const mode = useSyncExternalStore(subscribe, read, () => "dark" as Mode);
  const name = useId();
  return (
    <fieldset className="inline-flex rounded-full border border-line-strong p-1 text-sm">
      <legend className="sr-only">Appearance</legend>
      {MODES.map(([m, label]) => (
        <label
          key={m}
          className={`inline-flex min-h-11 cursor-pointer items-center rounded-full px-[min(1rem,5vw)] font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand ${mode === m ? "bg-fg text-bg" : "text-fg-muted hover:text-fg"}`}
        >
          <input type="radio" className="sr-only" name={name} checked={mode === m} onChange={() => apply(m)} />
          {label}
        </label>
      ))}
    </fieldset>
  );
}
