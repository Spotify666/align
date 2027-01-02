// The filmed shot as pictures drawn beforehand (scripts/batter/stills.mjs), for a page that only plays it. Live 3D kept a
// first visit waiting for seconds on a phone, and then stuttered (the owner, 2027-01-02: "feels buggy, like there is a lag").
// A picture costs next to nothing to show, and the browser unpacks each one away from the page. Only the few about to be
// seen are kept unpacked: all of them at once would be about 100 MB.

import type { AgeView } from "@/lib/age-view";
import made from "./shot-pictures.json";

/** When each picture is, on the clip's own clock. */
export const TIMES: readonly number[] = made.times;
export const reelUrl = (who: AgeView, hand: "right" | "left", theme: "dark" | "light") => `/art/batter/${made.files[who][hand][theme]}`;

/** The last picture at or before a time. */
export function pictureAt(t: number): number {
  let i = 0;
  while (i + 1 < TIMES.length && TIMES[i + 1]! <= t + 1e-4) i++;
  return i;
}

/** The pictures in a file: how many, how long each is, then each in turn. */
export function picturesIn(file: ArrayBuffer): Blob[] {
  const n = new DataView(file).getUint32(0, true);
  const sizes = Array.from(new Uint32Array(file, 4, n));
  let at = 4 * (n + 1);
  const out = sizes.map((size) => {
    at += size;
    return new Blob([file.slice(at - size, at)], { type: "image/webp" });
  });
  if (at !== file.byteLength) throw new Error("the file is cut short");
  return out;
}

/** Whether the rest will have arrived by the time it is needed, going by how fast it has come so far. */
export const canStart = (got: number, size: number, tookMs: number, playsMs: number) => got >= size || (got / size > 0.15 && (tookMs / got) * (size - got) < playsMs * 0.7);

/** How many pictures ahead are unpacked. */
const AHEAD = 12;

export class Reel {
  private ready = new Map<number, ImageBitmap>();
  private asked = new Map<number, Promise<boolean>>();
  private gone = false;
  private stop: (() => void) | null = null;
  /** Settled once every picture has arrived; refused if the rest couldn't. */
  whole: Promise<void> = Promise.resolve();
  constructor(private pictures: Blob[], private unpack: (b: Blob) => Promise<ImageBitmap> = (b) => createImageBitmap(b)) {}

  /** Ready as soon as the shot can play through without waiting for the rest, which goes on arriving (`playsMs`: how long it plays). */
  static async fetch(url: string, playsMs: number): Promise<Reel> {
    const ends = new AbortController();
    const r = await fetch(url, { signal: ends.signal });
    if (!r.ok || !r.body) throw new Error(`${r.status}`);
    const reel = new Reel([]);
    reel.stop = () => ends.abort();
    const began = performance.now();
    await new Promise<void>((start, fail) => {
      reel.whole = reel.fill(r.body!.getReader(), (got, size) => canStart(got, size, performance.now() - began, playsMs) && start());
      reel.whole.then(start, fail);
    });
    if (!(await reel.load(0))) throw new Error("this browser can't show it");
    return reel;
  }

  /** Takes the pictures out of the file as it arrives. */
  private async fill(from: ReadableStreamDefaultReader<Uint8Array>, came: (got: number, size: number) => void): Promise<void> {
    let held = new Uint8Array(64 * 1024);
    let got = 0;
    let at = 0;
    let sizes: number[] | null = null;
    let size = Infinity;
    for (;;) {
      const { done, value } = await from.read();
      if (done) break;
      if (got + value.length > held.length) {
        const more = new Uint8Array(Math.max(held.length * 2, got + value.length));
        more.set(held.subarray(0, got));
        held = more;
      }
      held.set(value, got);
      got += value.length;
      if (!sizes && got >= 4) {
        const n = new DataView(held.buffer).getUint32(0, true);
        at = 4 * (n + 1);
        if (got >= at) {
          sizes = Array.from(new Uint32Array(held.buffer, 4, n));
          size = sizes.reduce((a, b) => a + b, at);
        }
      }
      while (sizes && this.pictures.length < sizes.length && at + sizes[this.pictures.length]! <= got) {
        const next = at + sizes[this.pictures.length]!;
        this.pictures.push(new Blob([held.slice(at, next)], { type: "image/webp" }));
        at = next;
      }
      if (this.pictures.length) came(got, size);
    }
    if (!sizes || this.pictures.length < sizes.length) throw new Error("the file is cut short");
  }

  /** Whether a picture has arrived. */
  has(i: number): boolean {
    return i < this.pictures.length;
  }

  /** Unpacks a picture, once it has arrived; false if it can't be. */
  load(i: number): Promise<boolean> {
    if (!this.has(i)) return this.whole.then(() => !this.gone && this.has(i) && this.load(i), () => false);
    let p = this.asked.get(i);
    if (!p) {
      p = this.unpack(this.pictures[i]!).then(
        (bitmap) => {
          if (this.gone || !this.asked.has(i)) return bitmap.close(), false;
          this.ready.set(i, bitmap);
          return true;
        },
        () => false,
      );
      this.asked.set(i, p);
    }
    return p;
  }

  /** Gets the pictures after this one ready and lets go of those gone by. The first is always kept, to start again from. */
  around(i: number): void {
    const n = this.pictures.length;
    const wanted = new Set([0]);
    for (let k = i; k <= Math.min(i + AHEAD, n - 1); k++) wanted.add(k);
    for (const k of wanted) void this.load(k);
    for (const k of [...this.asked.keys()]) {
      if (wanted.has(k)) continue;
      this.ready.get(k)?.close();
      this.ready.delete(k);
      this.asked.delete(k);
    }
  }

  /** The newest picture that is ready between the one showing and the one it is time for. */
  latest(showing: number, due: number): number {
    for (let i = due; i > showing; i--) if (this.ready.has(i)) return i;
    return showing;
  }
  get(i: number): ImageBitmap | undefined {
    return this.ready.get(i);
  }
  dispose(): void {
    this.gone = true;
    this.stop?.();
    for (const b of this.ready.values()) b.close();
    this.ready.clear();
    this.asked.clear();
  }
}
