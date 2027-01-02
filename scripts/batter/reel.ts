// Run in a browser by stills.mjs: draws the batter's filmed shot, picture by picture, with the same drawing the app uses.

import { createBatterScene } from "@/components/model/batter-scene";
import type { AgeView } from "@/lib/age-view";
import { FILMED, HOME_VIEW as camera, HOME_VIEWS } from "@/lib/motion/moving";
import { toScreen } from "@/lib/motion/view";

/** A new picture once any part of him, or the bat, has moved this far (of the picture's 360 across), and never more than 60 a second. */
const FAR = 2.8;
const STEP = 1 / 120;

/** When each picture is taken, on the clip's own clock, up to contact (the defence is held there): often while he moves, seldom while he is still, and at each moment. */
export function times(): number[] {
  const at = (t: number) => Object.values(FILMED.poseAt(t)).filter((p): p is [number, number, number] => Array.isArray(p)).map((p) => toScreen(camera, p));
  const contact = moments[moments.length - 1]!;
  const all = Array.from({ length: Math.round((contact - FILMED.from) / STEP) + 1 }, (_, i) => FILMED.from + i * STEP);
  const out = [FILMED.from];
  let last = at(FILMED.from);
  for (const t of all.slice(1)) {
    const now = at(t);
    const moved = Math.max(...now.map(([x, y], i) => Math.hypot(x - last[i]![0], y - last[i]![1])));
    const moment = moments.find((m) => Math.abs(m - t) <= STEP / 2);
    if (moment === undefined && (moved < FAR || t - out[out.length - 1]! < 2 * STEP - 1e-6)) continue;
    out.push(moment ?? t);
    last = now;
  }
  return out.map((t) => +t.toFixed(4));
}

/** Him at each time as WebP (base64), on the page's own colour, or see-through without one. */
export async function pictures(who: AgeView, hand: "right" | "left", light: boolean, when: number[], wide: number, quality: number, ground: string | null): Promise<string[]> {
  const scene = createBatterScene(null, { who, light, sharp: 2 });
  if (!scene || !(await scene.ready)) throw new Error("he can't be drawn here");
  const c = Object.assign(document.createElement("canvas"), { width: wide, height: Math.round((wide * camera.H) / camera.W) });
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  const out: string[] = [];
  for (const t of when) {
    g.clearRect(0, 0, c.width, c.height);
    if (ground) {
      g.fillStyle = ground;
      g.fillRect(0, 0, c.width, c.height);
    }
    scene.draw(FILMED.poseAt(t), HOME_VIEWS[hand]);
    g.drawImage(scene.canvas, 0, 0, c.width, c.height);
    out.push(c.toDataURL("image/webp", quality).split(",")[1]!);
  }
  scene.dispose();
  return out;
}

export const moments = FILMED.moments.map((m) => m.t);
