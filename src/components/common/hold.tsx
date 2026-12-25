"use client";
// Short on the page, complete on demand (the owner, 2026-11-17: "the site is text heavy… replace
// it with a long press action on a shorter version of it to get the complete text… keep it
// simple"). <Hold> shows the short version with a small "i" after it; the full text opens in a
// sheet. Pressing and holding opens it, and since 2026-12-25 so does a plain tap: nothing on a
// screen tells a finger to hold, so a child or a first-time visitor never found what was behind it.
// A mouse click and the Enter or Space key open it too. One sheet serves the whole app
// (<HoldSheet>, mounted once in the layout).

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { openSheet } from "@/lib/open-sheet";
import { Info } from "../icons";

const HOLD_MS = 420;
const MOVE_PX = 10;

type Open = { title: ReactNode; body: ReactNode; from: HTMLElement | null } | null;
let current: Open = null;
/** When the sheet last opened: the finger that held it lifts onto the backdrop, which must not close it. */
let openedAt = 0;
const listeners = new Set<() => void>();
const show = (next: Open) => {
  current = next;
  if (next) openedAt = Date.now();
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/**
 * The short version of something worth reading in full. `children` is what the page shows;
 * `more` is the complete text, opened by a tap, a long press, a click or Enter.
 */
export function Hold({ children, more, className = "" }: { children: ReactNode; more: ReactNode; className?: string }) {
  const el = useRef<HTMLButtonElement>(null);
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number; fired: boolean } | null>(null);

  const open = () => show({ title: children, body: more, from: el.current });
  const cancel = () => {
    if (press.current) clearTimeout(press.current.timer);
  };

  return (
    <button
      ref={el}
      type="button"
      className={`hold ${className}`}
      aria-haspopup="dialog"
      onPointerDown={(e) => {
        press.current = null;
        if (e.pointerType === "mouse") return; // a mouse clicks
        const p = { x: e.clientX, y: e.clientY, fired: false, timer: setTimeout(() => {
          p.fired = true;
          navigator.vibrate?.(8);
          open();
        }, HOLD_MS) };
        press.current = p;
      }}
      onPointerMove={(e) => {
        const p = press.current;
        if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_PX) cancel();
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onPointerLeave={cancel}
      onContextMenu={(e) => e.preventDefault()}
      // The lift that ends a long press is also a click: it has opened already.
      onClick={() => !press.current?.fired && open()}
    >
      <span className="min-w-0">{children}</span>
      <Info size={15} className="hold-mark" />
      <span className="sr-only">, more</span>
    </button>
  );
}

/** The one sheet every <Hold> opens. Mounted once, in the root layout. */
export function HoldSheet() {
  const open = useSyncExternalStore(subscribe, () => current, () => null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open) openSheet(d);
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      className="hold-sheet"
      aria-labelledby="hold-sheet-h"
      onClose={() => {
        const from = current?.from;
        show(null);
        from?.focus({ preventScroll: true });
      }}
      onClick={(e) => e.target === dialog.current && Date.now() - openedAt > 600 && dialog.current?.close()}
    >
      {open && (
        <div className="mx-auto flex max-h-[min(80dvh,40rem)] w-full max-w-xl flex-col gap-3 overflow-y-auto p-5 sm:p-6">
          <h2 id="hold-sheet-h" className="font-semibold">{open.title}</h2>
          <div className="hold-body space-y-3 text-fg-muted">{open.body}</div>
          <button type="button" className="btn btn-ghost mt-2 self-start" onClick={() => dialog.current?.close()}>Close</button>
        </div>
      )}
    </dialog>
  );
}
