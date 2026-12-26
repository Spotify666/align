"use client";
// Keeps the screen on while two phones wait for each other: a phone that locks itself drops out of the
// pairing just when the ball is about to be bowled. Where a browser can't, nothing happens.

import { useEffect } from "react";

export function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    // The browser lets go of it whenever the page leaves the screen: asked for again on coming back.
    const hold = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then(
        (l) => (over ? void l.release() : void (lock = l)),
        () => undefined, // a battery saver may refuse
      );
    };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release().catch(() => undefined);
    };
  }, [on]);
}
