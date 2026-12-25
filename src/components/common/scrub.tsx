"use client";

import { useRef, type InputHTMLAttributes, type PointerEvent } from "react";

/** The slider's thumb is this wide (globals.css, .scrub), so its middle stops half of it inside each end. */
export const THUMB = 22;
/** A finger that moves this far sideways is moving along the slider; up or down, it scrolls the page. */
const SIDEWAYS_PX = 5;

/**
 * A slider a finger can use anywhere along it. An iPhone moves a slider only when its thumb is
 * grabbed; here a tap or a sideways drag on any part of it counts, and a finger that starts on it
 * while scrolling the page changes nothing. A mouse and the arrow keys work it as they would any
 * slider.
 */
export function Scrub({ value, max, onPick, className = "", ...rest }: { value: number; max: number; onPick: (value: number) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "max" | "onChange">) {
  const finger = useRef<{ x: number; y: number; moving: boolean } | null>(null);
  const pickUnder = (e: PointerEvent<HTMLInputElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const share = (e.clientX - box.left - THUMB / 2) / Math.max(1, box.width - THUMB);
    onPick(Math.round(Math.max(0, Math.min(1, share)) * max));
  };
  return (
    <input
      {...rest}
      type="range"
      min={0}
      max={max}
      value={value}
      className={`scrub ${className}`}
      // While a finger drags, the place under it decides, not the browser's own idea of the thumb.
      onChange={(e) => !finger.current?.moving && onPick(Number(e.target.value))}
      onPointerDown={(e) => {
        finger.current = e.pointerType === "mouse" ? null : { x: e.clientX, y: e.clientY, moving: false };
      }}
      onPointerMove={(e) => {
        const f = finger.current;
        if (!f) return;
        const dx = Math.abs(e.clientX - f.x);
        if (dx > SIDEWAYS_PX && dx > Math.abs(e.clientY - f.y)) f.moving = true;
        if (f.moving) pickUnder(e);
      }}
      onPointerUp={(e) => {
        if (finger.current && !finger.current.moving) pickUnder(e);
        finger.current = null;
      }}
      onPointerCancel={() => {
        finger.current = null;
      }}
    />
  );
}
