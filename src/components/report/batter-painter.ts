// The batter in kit, painted into any picture of a report: one drawing engine shared by every picture
// on the page (a phone allows only a few), fetched the first time a picture needs it. A clip that is
// still open, or a kept picture, never fetches it.

import type { Camera, MannequinScene } from "@/components/model/mannequin-view";
import type { Pose } from "@/engine/pose-model";

/** Paints the batter over what a canvas already holds, `camera.W` by `camera.H` in the canvas's own units. */
export type Paint = (ctx: CanvasRenderingContext2D, pose: Pose, camera: Camera, faint?: boolean) => void;

const made: { light?: Promise<Paint | null>; dark?: Promise<Paint | null> } = {};

/** Null where the device can't draw it; the picture then shows the body's points instead. */
export function batterPainter(light = false): Promise<Paint | null> {
  const key = light ? "light" : "dark";
  return (made[key] ??= import("@/components/model/mannequin-view")
    .then(({ createMannequinScene }) => {
      const scene = createMannequinScene(null, light);
      // A phone may take the graphics away from a page left open: the next picture starts again.
      scene?.canvas.addEventListener("webglcontextlost", () => delete made[key], { once: true });
      return scene && paintWith(scene, light);
    })
    .catch(() => {
      delete made[key];
      return null;
    }));
}

function paintWith(scene: MannequinScene, light: boolean): Paint {
  const inked = light ? document.createElement("canvas") : null;
  return (ctx, pose, camera, faint = false) => {
    scene.draw(pose, camera);
    ctx.save();
    if (faint) ctx.globalAlpha *= 0.32;
    // White kit on white paper: a thin line of ink round the whole batter keeps their shape.
    const ink = inked && silhouette(inked, scene.canvas);
    if (ink) for (const [x, y] of ROUND_IT) ctx.drawImage(ink, x, y, camera.W, camera.H);
    ctx.drawImage(scene.canvas, 0, 0, camera.W, camera.H);
    ctx.restore();
  };
}

/** How far the ink shows past the batter's edge, every way round (canvas units). */
const INK_LINE = 0.9;
const ROUND_IT = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4) * INK_LINE, Math.sin((i * Math.PI) / 4) * INK_LINE] as const);
function silhouette(c: HTMLCanvasElement, figure: HTMLCanvasElement): HTMLCanvasElement | null {
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  [c.width, c.height] = [figure.width, figure.height];
  ctx.drawImage(figure, 0, 0);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = "#4a463e";
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}
