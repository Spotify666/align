// Canvases that work on the page and in a worker (where there is no document).

export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
/** A frame the pose models can read: the player, a photo or a canvas. */
export type FrameSource = HTMLVideoElement | HTMLImageElement | AnyCanvas;

export function makeCanvas(w: number, h: number): AnyCanvas {
  if (typeof document !== "undefined") return Object.assign(document.createElement("canvas"), { width: w, height: h });
  return new OffscreenCanvas(w, h);
}

/** Pixel size of a frame source. */
export function sizeOf(source: FrameSource | ImageBitmap | ImageData): { w: number; h: number } {
  return "videoWidth" in source ? { w: source.videoWidth, h: source.videoHeight } : { w: source.width, h: source.height };
}

let where: "off" | "page" | "none" | undefined;
/**
 * What the body models can work on in this browser. They need WebGL 2 whichever path they run on:
 * on a canvas off the page (their own choice, and the only one in a worker), else on one made on
 * the page. A few browsers have neither: an old one, or a computer with its graphics switched off.
 */
export function graphics(): "off" | "page" | "none" {
  if (where) return where;
  const works = (make: () => AnyCanvas) => {
    try {
      const gl = make().getContext("webgl2") as WebGL2RenderingContext | null;
      gl?.getExtension("WEBGL_lose_context")?.loseContext(); // phones allow only a few at once
      return !!gl;
    } catch {
      return false;
    }
  };
  const page = typeof document !== "undefined" && (() => document.createElement("canvas"));
  return (where = typeof OffscreenCanvas !== "undefined" && works(() => new OffscreenCanvas(1, 1)) ? "off" : page && works(page) ? "page" : "none");
}

/** The canvas to give a model: none where it can make its own. */
export const modelCanvas = (): { canvas?: HTMLCanvasElement } => (graphics() === "page" ? { canvas: document.createElement("canvas") } : {});
