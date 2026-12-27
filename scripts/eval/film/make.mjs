// Films with a known answer, for scripts/checks/answers.mjs:
//   node scripts/eval/film/make.mjs <outDir> [id,id]
// Each entry of films.mjs is drawn frame by frame (film.ts, in a browser page), then recorded as a
// phone would save it: frame rate, size, compression, light, shake, a turned-phone flag. Beside each
// film, its answer key (<id>.json): when each ball was hit, and the list's own `truth`.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { build } from "vite";
import { FILMS } from "./films.mjs";

const root = new URL("../../../", import.meta.url).pathname;

/** The page that draws, as one script. */
export async function filmScript() {
  const made = await build({
    root, configFile: false, logLevel: "error", publicDir: false,
    resolve: { alias: { "@": `${root}src` } },
    define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
    build: { write: false, minify: false, lib: { entry: `${root}scripts/eval/film/film.ts`, formats: ["iife"], name: "Film" } },
  });
  return (Array.isArray(made) ? made : [made])[0].output.find((o) => o.type === "chunk").code;
}

/** Records one film; `rec` is how it is saved: { fps, crf, filter, codec, rotate, out }. */
export async function record(page, spec, rec, out) {
  const fps = rec.fps ?? 30;
  const info = await page.evaluate((s) => window.film(s), spec);
  const dir = `${out}.frames`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const n = Math.round(info.seconds * fps);
  for (let i = 0; i < n; i++) writeFileSync(`${dir}/${String(i).padStart(5, "0")}.jpg`, Buffer.from((await page.evaluate((t) => window.frameAt(t), i / fps)).split(",")[1], "base64"));
  // A quiet field; the ball pitching and the bat on it, so two phones filming one ball hear the same.
  const hear = info.hits.map((h) => `+0.7*exp(-60*(t-${h}))*gte(t,${h})*sin(2*PI*900*t)+0.25*exp(-40*(t-${h - 0.42}))*gte(t,${h - 0.42})*sin(2*PI*220*t)`).join("");
  const video = rec.codec === "vp9" ? ["-c:v", "libvpx-vp9", "-b:v", "0", "-crf", String(rec.crf ?? 32), "-deadline", "realtime", "-cpu-used", "6"] : ["-c:v", rec.codec === "hevc" ? "libx265" : "libx264", "-crf", String(rec.crf ?? 23), ...(rec.codec === "hevc" ? ["-tag:v", "hvc1"] : [])];
  const file = `${out}.${rec.ext ?? "mp4"}`;
  // A phone held upright saves a lying picture and a note to turn it: "rotate" does the same.
  const turn = rec.rotate === 90 ? "transpose=2," : rec.rotate === -90 ? "transpose=1," : rec.rotate === 180 ? "hflip,vflip," : "";
  const plain = rec.rotate ? `${out}.lying.mp4` : file;
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(fps), "-i", `${dir}/%05d.jpg`, "-f", "lavfi", "-i", `aevalsrc='0.02*random(0)-0.01${hear}':s=44100:d=${n / fps}`, "-vf", `${turn}${rec.filter ? `${rec.filter},` : ""}format=yuv420p`, ...(rec.vfr ? ["-fps_mode", "vfr"] : []), ...video, "-c:a", "aac", "-shortest", ...(rec.args ?? []), plain]);
  if (rec.rotate) {
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-display_rotation", String(rec.rotate), "-i", plain, "-c", "copy", file]);
    rmSync(plain);
  }
  rmSync(dir, { recursive: true, force: true });
  // Where every joint really was, sixty times a second.
  const joints = await page.evaluate((end) => Array.from({ length: Math.floor(end * 60) + 1 }, (_, i) => window.jointsAt(i / 60)), info.seconds);
  return { ...info, fps, file, joints };
}

export async function filmPage(browser) {
  const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
  // The batter's own files come from the repo, at an address of no real site.
  await page.route("http://film.test/**", (r) => {
    const { pathname } = new URL(r.request().url());
    return pathname === "/" ? r.fulfill({ contentType: "text/html", body: "<!doctype html>" }) : r.fulfill({ path: `${root}public${pathname}` }).catch(() => r.abort());
  });
  await page.goto("http://film.test/");
  await page.addScriptTag({ content: await filmScript() });
  await page.waitForFunction(() => document.title === "ready", null, { timeout: 60000 });
  return page;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [, , out, only] = process.argv;
  if (!out) throw new Error("usage: node scripts/eval/film/make.mjs <outDir> [id,id]");
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await filmPage(browser);
  for (const f of FILMS.filter((f) => !only || only.split(",").includes(f.id))) {
    const began = Date.now();
    const info = await record(page, f.film, f.rec ?? {}, `${out}/${f.id}`);
    writeFileSync(`${out}/${f.id}.json`, JSON.stringify({ ...f, starts: info.starts, hits: info.hits, size: [info.w, info.h], file: info.file.split("/").pop() }, null, 1));
    writeFileSync(`${out}/${f.id}.joints`, JSON.stringify(info.joints));
    console.log(`${f.id} ${info.w}x${info.h} ${info.seconds.toFixed(1)} s, made in ${((Date.now() - began) / 1000).toFixed(0)} s`);
  }
  await browser.close();
}
