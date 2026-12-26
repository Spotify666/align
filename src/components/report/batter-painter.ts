// The batter, painted into any picture of a report: one drawing engine shared by every picture on the page (a
// phone allows only a few), and the batter's file, both fetched the first time a picture needs them. A clip that
// is still open, or a kept picture, never fetches them.

import type { BatterScene } from "@/components/model/batter-scene";
import type { Pose } from "@/engine/pose-model";
import type { AgeView } from "@/lib/age-view";
import type { Camera } from "@/lib/motion/view";

/** Paints the batter over what a canvas already holds, `camera.W` by `camera.H` in the canvas's own units: the whole batter with the shadow under them, or only their outline. */
export type Paint = (ctx: CanvasRenderingContext2D, pose: Pose, camera: Camera, outline?: boolean) => void;

interface Made {
  who: AgeView;
  paint: Promise<Paint | null>;
  scene: BatterScene | null;
}
const made: { light?: Made; dark?: Made } = {};

/** `who`: whose body it is drawn with. Null where the device can't draw it; the picture then shows the body's points instead. */
export function batterPainter(who: AgeView, light = false): Promise<Paint | null> {
  const key = light ? "light" : "dark";
  const before = made[key];
  if (before?.who === who) return before.paint;
  before?.scene?.dispose(); // one of each at a time
  const mine: Made = { who, scene: null, paint: Promise.resolve(null) };
  const forget = () => {
    if (made[key] === mine) delete made[key];
  };
  mine.paint = import("@/components/model/batter-scene")
    .then(async ({ createBatterScene }) => {
      if (made[key] !== mine) return null;
      const scene = (mine.scene = createBatterScene(null, { light, who }));
      // A phone may take the graphics away from a page left open: the next picture starts again.
      scene?.canvas.addEventListener("webglcontextlost", forget, { once: true });
      return scene && (await scene.ready) ? paintWith(scene, light) : null;
    })
    .catch(() => {
      forget(); // asked for again next time
      return null;
    });
  made[key] = mine;
  return mine.paint;
}

function paintWith(scene: BatterScene, light: boolean): Paint {
  const sheets = { ink: null as HTMLCanvasElement | null, edge: null as HTMLCanvasElement | null, rim: null as HTMLCanvasElement | null };
  return (ctx, pose, camera, outline = false) => {
    const { W, H } = camera;
    const figure = scene.canvas;
    if (outline) {
      if (!scene.draw(pose, camera, null, false)) return;
      // Only the edge of this batter, chalk with a dark line outside it, so it reads over the other one's whites and on a dark page.
      const rim = (sheets.rim ??= document.createElement("canvas"));
      const to = rim.getContext("2d");
      const [chalk, dark] = [filled((sheets.ink ??= document.createElement("canvas")), figure, "#f4f1e8"), filled((sheets.edge ??= document.createElement("canvas")), figure, "rgba(5,5,5,0.75)")];
      if (!to || !chalk || !dark) return;
      [rim.width, rim.height] = [figure.width, figure.height];
      const px = figure.width / W;
      around(to, dark, 2.9 * px, rim.width, rim.height);
      around(to, chalk, 1.7 * px, rim.width, rim.height);
      to.globalCompositeOperation = "destination-out";
      to.drawImage(figure, 0, 0);
      ctx.drawImage(rim, 0, 0, W, H);
      return;
    }
    // White kit on white paper: a thin line of ink round the whole batter keeps their shape.
    const ink = light && scene.draw(pose, camera, null, false) && filled((sheets.ink ??= document.createElement("canvas")), figure, "#4a463e");
    if (!scene.draw(pose, camera)) return;
    if (ink) around(ctx, ink, 0.9, W, H);
    ctx.drawImage(figure, 0, 0, W, H);
  };
}

/** The batter's whole shape in one colour. */
function filled(c: HTMLCanvasElement, figure: HTMLCanvasElement, color: string): HTMLCanvasElement | null {
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  [c.width, c.height] = [figure.width, figure.height];
  ctx.drawImage(figure, 0, 0);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}
/** That shape drawn a little out every way round, so it shows past the figure's own edge by `out`. */
function around(ctx: CanvasRenderingContext2D, shape: HTMLCanvasElement, out: number, w: number, h: number) {
  for (let i = 0; i < 12; i++) ctx.drawImage(shape, Math.cos((i * Math.PI) / 6) * out, Math.sin((i * Math.PI) / 6) * out, w, h);
}
