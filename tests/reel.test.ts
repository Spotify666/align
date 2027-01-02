import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FILMED, HOME_VIEWS } from "@/lib/motion/moving";
import { toScreen } from "@/lib/motion/view";
import { canStart, pictureAt, picturesIn, Reel, reelUrl, TIMES } from "@/lib/motion/reel";
import made from "@/lib/motion/shot-pictures.json";

const fileOf = (who: "adult" | "teen" | "child", hand: "right" | "left", theme: "dark" | "light") => {
  const b = readFileSync(`public${reelUrl(who, hand, theme)}`);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const hash = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex").slice(0, 10);

describe("the filmed shot as pictures", () => {
  it("is drawn from today's batter and today's shot (else run scripts/batter/stills.mjs)", () => {
    expect(made.from).toEqual({ shot: hash("src/lib/motion/filmed.json"), batter: hash("src/lib/batter-files.ts") });
  });

  it("goes from the stance to contact, in order, with a picture at each moment", () => {
    expect(TIMES[0]).toBeCloseTo(FILMED.from, 3);
    expect(TIMES.every((t, i) => !i || t > TIMES[i - 1]!)).toBe(true);
    for (const m of FILMED.moments) expect(TIMES[pictureAt(m.t)], m.label).toBeCloseTo(m.t, 3);
    expect(pictureAt(0)).toBe(0);
    expect(pictureAt(99)).toBe(TIMES.length - 1);
    expect(TIMES[TIMES.length - 1]).toBeCloseTo(FILMED.moments[2]!.t, 3);
  });

  it("has no gap long enough to see as a stutter", () => {
    // On the clip's clock: played at half speed, 30 pictures a second or more, slow parts included, and 15 only while nothing moves enough to see.
    for (let i = 1; i < TIMES.length; i++) expect(TIMES[i]! - TIMES[i - 1]!, `picture ${i}`).toBeLessThanOrEqual(1 / 30 + 1e-3);
    const at = (t: number) => ["head", "front_wrist", "front_knee", "front_foot", "bat_toe"].map((j) => toScreen(HOME_VIEWS.right, FILMED.poseAt(t)[j as "head"]));
    for (let i = 1; i < TIMES.length; i++) {
      if (TIMES[i]! - TIMES[i - 1]! <= 1 / 60 + 1e-3) continue;
      const [a, b] = [at(TIMES[i - 1]!), at(TIMES[i]!)];
      for (const [k, [x, y]] of a.entries()) expect(Math.hypot(x - b[k]![0], y - b[k]![1]), `picture ${i}`).toBeLessThan(2);
    }
  });

  it("has every picture for every age, either hand, in both themes, and starts from the one the page opens with", async () => {
    for (const who of ["adult", "teen", "child"] as const)
      for (const [hand, theme] of [["right", "dark"], ["right", "light"], ["left", "dark"], ["left", "light"]] as const) {
        const pictures = picturesIn(fileOf(who, hand, theme));
        const named = hand === "left" ? `left-${theme}` : theme;
        expect(pictures).toHaveLength(TIMES.length);
        for (const p of pictures) expect(Buffer.from(await p.slice(8, 12).arrayBuffer()).toString()).toBe("WEBP");
        if (who === "adult") expect(Buffer.from(await pictures[0]!.arrayBuffer()).equals(readFileSync(`public/art/batter/stance-${named}.webp`))).toBe(true);
      }
    for (const still of ["backlift", "foot-down", "contact"]) for (const named of ["dark", "light", "left-dark", "left-light"]) expect(existsSync(`public/art/batter/${still}-${named}.webp`)).toBe(true);
    expect(() => picturesIn(fileOf("adult", "right", "dark").slice(0, -10))).toThrow();
  });
});

describe("the file as it arrives", () => {
  const size = fileOf("adult", "right", "dark").byteLength;
  const served = (bytes: ArrayBuffer, piece = 7001) => {
    let at = 0;
    const body = new ReadableStream<Uint8Array>({ pull: (c) => (at < bytes.byteLength ? c.enqueue(new Uint8Array(bytes.slice(at, (at += piece)))) : c.close()) });
    vi.stubGlobal("fetch", async () => new Response(body));
    vi.stubGlobal("createImageBitmap", async (b: Blob) => ({ size: b.size, close() {} }));
  };
  afterEach(() => vi.unstubAllGlobals());

  it("gives the same pictures as the whole file", async () => {
    const file = fileOf("adult", "right", "dark");
    served(file);
    const reel = await Reel.fetch("x", 2000);
    await reel.whole;
    for (const [i, p] of picturesIn(file).entries()) {
      expect(await reel.load(i)).toBe(true);
      expect((reel.get(i) as unknown as Blob).size).toBe(p.size);
    }
    expect(reel.has(TIMES.length)).toBe(false);
    reel.dispose();
  });

  it("says so when it is cut short", async () => {
    served(fileOf("adult", "right", "dark").slice(0, -10), 1e9);
    const reel = await Reel.fetch("x", 2000);
    await expect(reel.whole).rejects.toThrow("cut short");
    expect(await reel.load(TIMES.length - 1)).toBe(false);
  });

  it("starts early only on a connection that will keep up", () => {
    expect(canStart(size * 0.2, size, 100, 2000)).toBe(true);
    expect(canStart(size * 0.2, size, 2000, 2000)).toBe(false);
    expect(canStart(size * 0.1, size, 1, 2000)).toBe(false);
    expect(canStart(size, size, 1e6, 2000)).toBe(true);
  });
});

describe("a left-hander", () => {
  it("plays the same movement facing the other way, the line on their own joints", () => {
    const { right, left } = HOME_VIEWS;
    for (const t of TIMES) for (const joint of ["head", "front_shoulder", "front_knee", "front_foot"] as const) {
      const [x, y] = toScreen(right, FILMED.poseAt(t)[joint]);
      const [u, v] = toScreen(left, FILMED.poseAt(t)[joint]);
      // The pictures over him on the landing turn round by this (globals.css).
      expect(u).toBeCloseTo(right.W - x, 6);
      expect(v).toBeCloseTo(y, 6);
    }
  });
  it("is drawn for himself, not the right-hander turned over", () => {
    expect(new Set(Object.values(made.files).flatMap((f) => [f.right.dark, f.left.dark, f.right.light, f.left.light])).size).toBe(12);
    expect(readFileSync("scripts/batter/reel.ts", "utf8")).toContain("HOME_VIEWS[hand]");
  });
});

describe("what is kept unpacked", () => {
  it("is only the few pictures about to be seen, and the first", async () => {
    let open = 0;
    const unpack = vi.fn(async () => (open++, { close: () => void open-- }) as unknown as ImageBitmap);
    const reel = new Reel(Array.from({ length: 50 }, () => new Blob(["x"])), unpack);
    for (let i = 0; i < 50; i++) {
      reel.around(i);
      await new Promise((r) => setTimeout(r));
      expect(reel.get(i)).toBeDefined();
      expect(reel.get(0)).toBeDefined();
      expect(open).toBeLessThanOrEqual(14);
    }
    reel.dispose();
    expect(open).toBe(0);
  });

  it("never shows a picture that isn't ready, and never goes back", async () => {
    const reel = new Reel(Array.from({ length: 9 }, () => new Blob(["x"])), async () => ({ close() {} }) as unknown as ImageBitmap);
    expect(reel.latest(0, 5)).toBe(0);
    await reel.load(3);
    expect(reel.latest(0, 5)).toBe(3);
    expect(reel.latest(4, 5)).toBe(4);
  });
});
