// The batter's filmed shot as pictures, drawn beforehand so a page has nothing to work out (docs/15):
//   public/art/batter/<backlift|foot-down|contact>-<dark|light>.webp  him at his three moments, see-through round him
//     (the landing's three pictures, the first screen of a check, the picture a link shows)
//   public/art/batter/stance-<dark|light>.webp  the shot's first picture, there with the page
//   each again with "left-" before the theme: a left-hander, built from their own sides, never a right-hander turned over
//   public/art/batter/shot-<age>-[left-]<theme>.<hash>.bin  the whole shot, every picture in one file (lib/motion/reel.ts)
//   src/lib/motion/shot-pictures.json  when each picture is, and the files' names
// Run it after the batter or the filmed shot changes (tests/reel.test.ts says so), and look at the result:
//   node scripts/batter/stills.mjs
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { rolldown } from "rolldown";

const root = new URL("../..", import.meta.url).pathname;
const art = `${root}public/art/batter/`;
const PAGE = { dark: "#050505", light: "#F4F1E8" }; // --paper in each theme (globals.css)
const [WIDE, QUALITY, BRIEF] = [720, 0.62, 0.35];

const bundle = await rolldown({ input: `${root}scripts/batter/reel.ts`, resolve: { alias: { "@": `${root}src` } }, transform: { define: { "process.env.NODE_ENV": '"production"' } } });
const code = (await bundle.generate({ format: "iife", name: "reel" })).output[0].code;
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const open = async () => {
  const page = await browser.newPage({ deviceScaleFactor: 2 });
  await page.route("**/*", (r) => {
    const { pathname } = new URL(r.request().url());
    return r.fulfill(pathname === "/" ? { contentType: "text/html", body: "<body></body>" } : { body: readFileSync(`${root}public${pathname}`) });
  });
  await page.goto("http://localhost/");
  await page.addScriptTag({ content: code });
  return page;
};
const draw = async (...args) => {
  const page = await open();
  const out = await page.evaluate((a) => globalThis.reel.pictures(...a), args);
  await page.close();
  return out.map((p) => Buffer.from(p, "base64"));
};

const first = await open();
const { times, moments } = await first.evaluate(() => ({ times: globalThis.reel.times(), moments: globalThis.reel.moments }));
await first.close();
const files = {};
for (const old of readdirSync(art).filter((f) => f.startsWith("shot-"))) rmSync(art + old);
for (const [hand, theme] of [["right", "dark"], ["right", "light"], ["left", "dark"], ["left", "light"]]) {
  const named = hand === "left" ? `left-${theme}` : theme;
  const [stills, ...shots] = await Promise.all([
    draw("adult", hand, theme === "light", moments, WIDE, 0.86, null),
    ...["adult", "teen", "child"].map((who) => draw(who, hand, theme === "light", times, WIDE, QUALITY, PAGE[theme], BRIEF)),
  ]);
  ["backlift", "foot-down", "contact"].forEach((name, i) => writeFileSync(`${art}${name}-${named}.webp`, stills[i]));
  ["adult", "teen", "child"].forEach((who, k) => {
    // How many, how long each is, then the pictures themselves.
    const head = Buffer.from(new Uint32Array([shots[k].length, ...shots[k].map((p) => p.length)]).buffer);
    const file = Buffer.concat([head, ...shots[k]]);
    const name = `shot-${who}-${named}.${createHash("sha256").update(file).digest("hex").slice(0, 10)}.bin`;
    writeFileSync(art + name, file);
    ((files[who] ??= {})[hand] ??= {})[theme] = name;
    console.log(name, Math.round(file.length / 1024), "KB");
  });
  writeFileSync(`${art}stance-${named}.webp`, shots[0][0]);
}
await browser.close();
const of = (path) => createHash("sha256").update(readFileSync(root + path)).digest("hex").slice(0, 10);
writeFileSync(`${root}src/lib/motion/shot-pictures.json`, JSON.stringify({ from: { shot: of("src/lib/motion/filmed.json"), batter: of("src/lib/batter-files.ts") }, times, files }, null, 1) + "\n");
console.log(times.length, "pictures");
