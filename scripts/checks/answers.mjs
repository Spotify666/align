// Is the answer right? Films whose every movement is known (scripts/eval/film) go through the whole
// app as a person's video would, from choosing the file to the report, and what the report says is
// marked against the answer key:
//   npm run check:answers                    draws the films, builds nothing, asks http://localhost:3123
//   BASE=http://localhost:3131 FILMS=<dir> ONLY=ffd-side,drive-end node scripts/checks/answers.mjs
// Right: a defence confirmed as the one it is, any other shot not confirmed as a defence.
// Can't tell: a defence not confirmed, with the reason said. Wrong: a defence called something else,
// or anything else called a defence. A wrong answer fails the check, and so does any film that did
// better the last time (tests/baselines/answers.json).
// The films are drawings: this shows that the path from a video file to the words on the screen keeps
// hold of a known answer. Whether Aline is right about real batters is for real clips (scripts/eval).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { answered, follow, SOFT_GL } from "../../tests/e2e/helpers.mjs";

const base = process.env.BASE ?? "http://localhost:3123";
const dir = process.env.FILMS;
const out = process.env.OUT ?? null;
const only = process.env.ONLY?.split(",") ?? null;
const at = +(process.env.AT ?? 2); // films asked at once
if (!dir || !existsSync(dir)) throw new Error("FILMS=<folder made by scripts/eval/film/make.mjs>");
if (out) mkdirSync(out, { recursive: true });
const films = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8"))).filter((f) => f.truth && (!only || only.some((o) => (o.endsWith("*") ? f.id.startsWith(o.slice(0, -1)) : f.id === o))));

const NAMES = { front_foot_defence: "front-foot defence", back_foot_defence: "back-foot defence" };

async function ask(browser, film) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    await ctx.addInitScript(() => localStorage.setItem("align:pose-delegate", "CPU"));
    await answered(ctx, { handedness: film.truth.hand, ...(film.says ?? {}) });
    await ctx.route(/supabase\.co/, (r) => r.fulfill({ status: r.request().url().includes("/auth/") ? 401 : 200, contentType: "application/json", body: "[]" }));
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const began = Date.now();
    await page.goto(`${base}/check`, { waitUntil: "load" });
    await page.locator("input[type=file]").first().setInputFiles(`${dir}/${film.file}`);
    const steps = [];
    const stopped = await follow(page, /\/report\//, (s) => steps.push(s));
    const took = (Date.now() - began) / 1000;
    if (stopped) return { film, stopped, steps, took, errors };
    await page.locator("#verdict").waitFor({ timeout: 30000 });
    const said = (await page.locator("#verdict").innerText()).replace(/\s+/g, " ").trim();
    const lines = (await page.getByRole("list", { name: "Summary" }).innerText().catch(() => "")).replace(/\s+/g, " ").trim();
    const id = page.url().split("/report/")[1];
    const kept = await page.evaluate((key) => new Promise((done) => {
      indexedDB.open("align").onsuccess = (e) => {
        const get = e.target.result.transaction("analyses").objectStore("analyses").get(key);
        get.onsuccess = () => done(get.result);
      };
    }), id);
    if (out) {
      await page.screenshot({ path: `${out}/${film.id}.png` });
      const b64 = await page.evaluate((key) => new Promise((done) => {
        indexedDB.open("align").onsuccess = (e) => {
          const get = e.target.result.transaction("tracks").objectStore("tracks").get(key);
          get.onsuccess = () => { let s = ""; for (const x of new Uint8Array(get.result)) s += String.fromCharCode(x); done(btoa(s)); };
        };
      }), id);
      writeFileSync(`${out}/${film.id}.tracks.b64`, b64);
      writeFileSync(`${out}/${film.id}.payload.json`, JSON.stringify(kept.payload));
    }
    return { film, said, lines, payload: kept.payload, steps, took, errors };
  } finally {
    await ctx.close();
  }
}

/** right | cant | wrong, and in what. */
function mark(r) {
  const { truth } = r.film;
  const p = r.payload;
  const confirmed = p?.analysis_status === "valid" ? p.requested_shot : null;
  const named = p?.analysis_status === "invalid_for_requested_analysis" ? (p.observed_shot?.label ?? null) : null;
  const graded = truth.shot in NAMES;
  const verdict = confirmed ? (confirmed === truth.shot ? "right" : "wrong") : graded ? (named && named !== truth.shot ? "wrong" : "cant") : "right";
  const wrongs = [];
  if (p) {
    if (p.handedness !== truth.hand) wrongs.push(`batter read as ${p.handedness}-handed`);
    if (p.camera_view !== truth.view) wrongs.push(`camera read as ${p.camera_view}`);
  }
  return { verdict, named, wrongs };
}

const results = [];
const waiting = [...films];
await Promise.all(Array.from({ length: Math.min(at, films.length) }, async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: SOFT_GL });
  for (let film = waiting.shift(); film; film = waiting.shift()) {
    const r = await ask(browser, film).catch((e) => ({ film, stopped: `BROKE: ${e.message.slice(0, 200)}`, steps: [], errors: [], took: 0 }));
    const m = mark(r);
    const contact = r.payload?.events.find((e) => e.type === "contact");
    results.push({ ...r, ...m });
    console.log(`${m.verdict === "right" ? "  " : m.verdict === "cant" ? "? " : "X "}${film.id.padEnd(18)} ${r.took.toFixed(0).padStart(3)} s  ${(r.said ?? `stopped: ${r.stopped}`).slice(0, 150)}${r.payload ? ` | ${r.payload.status_reason}` : ""}${m.wrongs.length ? ` | ${m.wrongs.join(", ")}` : ""}${contact ? ` | contact f${contact.frame}` : ""}${r.errors.length ? ` | PAGE ERRORS ${r.errors.join("; ").slice(0, 200)}` : ""}`);
    if (r.lines) console.log(`     ${r.lines.slice(0, 260)}`);
  }
  await browser.close();
}));
const count = (v) => results.filter((r) => r.verdict === v).length;
console.log(`\n${results.length} films: ${count("right")} right, ${count("cant")} can't tell, ${count("wrong")} wrong; ${results.filter((r) => r.wrongs.length).length} with the hand or the camera misread.`);
if (out) writeFileSync(`${out}/results.json`, JSON.stringify(results.map(({ payload, ...r }) => ({ ...r, film: r.film.id, status: payload?.analysis_status, reason: payload?.status_reason })), null, 1));
process.exitCode = count("wrong") || results.some((r) => r.errors.length || r.stopped?.startsWith("BROKE")) ? 1 : 0;
