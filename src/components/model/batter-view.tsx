"use client";
// The batter in a page, as big as the space given: drawn again only when the pose, the camera, the pick or the size
// changes (batter-scene.ts), in the same paint as whatever the page draws over him. Whoever uses it is told
// when he can be seen, and when this device can't draw him.

import { useEffect, useLayoutEffect, useRef } from "react";
import type { Handle, Pose } from "@/engine/pose-model";
import type { AgeView } from "@/lib/age-view";
import type { Camera } from "@/lib/motion/view";
import { useTheme } from "../use-theme";
import { createBatterScene, type BatterScene } from "./batter-scene";

export function BatterView({ pose, camera, who, selected = null, onReady }: { pose: Pose; camera: Camera; who: AgeView; selected?: Handle | null; onReady: (drawn: boolean) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const scene = useRef<BatterScene | null>(null);
  const shown = useRef<() => void>(() => {});
  const light = useTheme() === "light";

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const s = createBatterScene(el, { who, light });
    if (!s) return onReady(false);
    let live = true;
    scene.current = s;
    shown.current(); // drawn as soon as he has arrived
    void s.ready.then((ok) => live && onReady(ok));
    const ro = new ResizeObserver(() => shown.current());
    ro.observe(el);
    return () => {
      live = false;
      ro.disconnect();
      s.dispose();
      scene.current = null;
    };
  }, [who, light, onReady]);

  useLayoutEffect(() => {
    shown.current = () => scene.current?.draw(pose, camera, selected);
    shown.current();
  }, [pose, camera, selected]);

  return <div ref={box} className="pointer-events-none absolute inset-0" aria-hidden />;
}
