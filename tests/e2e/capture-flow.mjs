// End-to-end check of the automatic capture flow in Chromium.
//   node tests/e2e/capture-flow.mjs <baseUrl> <clip-or-photo[,photo…]> <outPrefix> [width] [height]
// Add screen → (automatic: read, shot, batter, camera, check, track, report) → report → PDF.
// MARK=1 then names the shot, opens "Add ball and bat" from the report and skips every mark (the name stays). AGE=u13|13_15|16_18|adult|masters
// opens the report as that age sees it.
import { chromium } from "@playwright/test";
import { answered, follow, SOFT_GL } from "./helpers.mjs";
const [, , base, media, out, w = "390", h = "844"] = process.argv;
const files = media.split(",");
const isPhoto = files.every((f) => /\.(jpe?g|png|webp|heic)$/i.test(f));
const launchArgs = { executablePath: process.env.CHROMIUM_PATH, args: SOFT_GL };
const ctxOpts = { viewport: { width: +w, height: +h }, deviceScaleFactor: 1, acceptDownloads: true, isMobile: +w < 700, hasTouch: +w < 700 };
// USER_DATA=<dir> keeps the device's saved analyses between runs (e.g. to test Compare).
const launched = process.env.USER_DATA ? null : await chromium.launch(launchArgs);
const ctx = launched ? await launched.newContext(ctxOpts) : await chromium.launchPersistentContext(process.env.USER_DATA, { ...launchArgs, ...ctxOpts });
// Close the browser itself (closing only a context leaves it running and the script never exits).
const browser = { close: () => (launched ? launched.close() : ctx.close()) };
// Pin the pose path (as a returning device would have it) for repeatable runs.
// NO_WORKERS=1 runs every step on the page (no worker pool).
if (process.env.NO_WORKERS) await ctx.addInitScript(() => localStorage.setItem("align:workers", "off"));
if (process.env.POSE_DELEGATE) await ctx.addInitScript((d) => localStorage.setItem("align:pose-delegate", d), process.env.POSE_DELEGATE);
await answered(ctx, process.env.AGE ? { ageBand: process.env.AGE } : {});
const page = await ctx.newPage();
const t0 = Date.now();
// THROTTLE=<n> slows the page's CPU n× (4 ≈ a mid-range phone), to time each step as a phone would.
const cdp = await ctx.newCDPSession(page);
if (process.env.THROTTLE) await cdp.send("Emulation.setCPUThrottlingRate", { rate: +process.env.THROTTLE });
// PROFILE=<file.cpuprofile> records a CPU profile of the whole analysis (open in Chrome DevTools).
if (process.env.PROFILE) {
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 1000 });
}
page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
// Errors inside the analysis workers.
page.on("worker", (w) => w.on("console", (m) => m.type() === "error" && !/XNNPACK/.test(m.text()) && console.log("WORKER", m.text().slice(0, 300))));
page.on("console", (m) => { if (m.text().startsWith("[align:time]")) console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${m.text()}`); if (m.type() === "error" && !/ERR_CERT|favicon/.test(m.text())) console.log("CONSOLE", m.text().slice(0, 200)); });
const step = (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${s}`);
const shot = (name) => page.screenshot({ path: `${out}_${name}.png`, fullPage: false });

// SHOT=back runs the back-foot defence analysis instead.
await page.goto(base + "/check" + (process.env.SHOT === "back" ? "?shot=back" : ""), { waitUntil: "load" });
await shot("add");
// The photo picker is the only one that takes several files.
await page.locator(isPhoto ? "input[type=file][multiple]" : "input[type=file]").first().setInputFiles(files);
step("files set");
if (process.env.PROFILE) await cdp.send("Profiler.start");

let shotTaken = false;
const stopped = await follow(page, /\/report\//, step, async () => {
  if (shotTaken || !(await page.locator("[aria-label='Analysis progress'] li:has(.step-note)").count().catch(() => 0))) return;
  shotTaken = true;
  await shot("working");
});
if (stopped) {
  step("STOPPED: " + stopped);
  await shot("stopped");
  await browser.close();
  process.exit(0);
}
await page.waitForURL(/\/report\//, { timeout: 60000 });
await page.locator("#verdict").waitFor({ timeout: 30000 });
if (process.env.PROFILE) {
  const { profile } = await cdp.send("Profiler.stop");
  (await import("node:fs")).writeFileSync(process.env.PROFILE, JSON.stringify(profile));
}
step("report: " + (await page.locator("#verdict").innerText()));
step("summary: " + (await page.getByRole("list", { name: "Summary" }).innerText().catch(() => "")).replace(/\s+/g, " "));
await shot("summary");
// Everything else sits in the report's rows, closed until opened.
await page.getByRole("button", { name: /^(Evidence|See your shot)/ }).click();
step(`rows: ${(await page.locator("main button[aria-expanded]").allInnerTexts()).map((t) => t.split("\n")[0]).filter(Boolean).join(", ")} | addBallBat=${await page.getByRole("link", { name: "Add ball and bat" }).count()}`);
await page.waitForTimeout(1500);
await shot("report");
if (process.env.EXPORT_TRACKS) {
  // Save the tracked observation (align-tracks-v1, base64) for offline engine checks.
  const id = page.url().split("/report/")[1];
  const b64 = await page.evaluate((key) => new Promise((resolve, reject) => {
    const req = indexedDB.open("align");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const get = req.result.transaction("tracks").objectStore("tracks").get(key);
      get.onsuccess = () => {
        const u8 = new Uint8Array(get.result);
        let s = "";
        for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
        resolve(btoa(s));
      };
      get.onerror = () => reject(get.error);
    };
  }), id);
  (await import("node:fs")).writeFileSync(process.env.EXPORT_TRACKS, b64);
  step("tracks exported");
}
const stage = page.locator(".stage").first();
if (await stage.count()) {
  await stage.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await stage.screenshot({ path: `${out}_evidence.png` });
}
const viewer = page.getByRole("region", { name: "The shot" });
if (process.env.VIEWER && (await stage.count())) {
  // Play slowly and capture the stage: what is drawn must sit on the batter in every shot.
  await page.getByRole("button", { name: "Play" }).first().click();
  for (let k = 0; k < 4; k++) {
    await page.waitForTimeout(1600);
    await stage.screenshot({ path: `${out}_play${k}.png` });
  }
  await page.waitForTimeout(9000);
  step("after play: " + (await viewer.locator("input[type=range]").getAttribute("aria-valuetext").catch(() => "?")));
  for (const tab of ["3D", "Compare"]) {
    if (!(await page.getByRole("tab", { name: tab }).count())) {
      step(`${tab}: not offered here`);
      continue;
    }
    await page.getByRole("tab", { name: tab }).click();
    await page.waitForTimeout(2500);
    await viewer.screenshot({ path: `${out}_${tab.toLowerCase()}.png` });
    step(`${tab}: ${(await viewer.innerText()).replace(/\s+/g, " ").slice(0, 300)}`);
  }
  if (await page.getByRole("tab", { name: "The shot" }).count()) await page.getByRole("tab", { name: "The shot" }).click();
}
await page.screenshot({ path: `${out}_report_full.png`, fullPage: true });
const reportUrl = page.url();
{
  // The paper version, in a tab of its own: the clip stays open in this one.
  const paper = await ctx.newPage();
  await paper.goto(`${reportUrl}/print`, { waitUntil: "load" });
  const [download] = await Promise.all([paper.waitForEvent("download", { timeout: 30000 }), paper.getByRole("button", { name: "Download PDF" }).click()]);
  await download.saveAs(`${out}_report.pdf`);
  step("pdf saved " + download.suggestedFilename());
  await paper.close();
}
if (process.env.MARK && (await page.getByRole("link", { name: "Add ball and bat" }).count())) {
  await page.locator("summary", { hasText: "Name and notes" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Nets, Tuesday");
  await page.getByLabel("Notes").fill("Felt late");
  await page.getByLabel("Notes").blur();
  await page.getByText("Saved.", { exact: true }).waitFor();
  await page.getByRole("link", { name: "Add ball and bat" }).click();
  await page.getByRole("button", { name: "I can't see the stumps" }).waitFor({ timeout: 30000 });
  step("marking opened from report");
  await shot("mark");
  for (const label of ["I can't see the stumps", "I can't see the bounce", "I can't see them meet", "I can't see the ball", "I can't see the bat"]) {
    await page.getByRole("button", { name: label }).click({ timeout: 10000 }).catch(() => console.log("skip missing", label));
  }
  await page.waitForURL(reportUrl, { timeout: 60000 });
  await page.locator("#verdict").waitFor({ timeout: 30000 });
  step("report after marking: " + (await page.locator("#verdict").innerText()));
  // The shot itself, as this device keeps it: its name, the notes, and whether it was left to Aline.
  const kept = await page.evaluate(
    (id) =>
      new Promise((done) => {
        indexedDB.open("align").onsuccess = (e) => {
          const get = e.target.result.transaction("analyses").objectStore("analyses").get(id);
          get.onsuccess = () => done([get.result.title, get.result.notes, get.result.session?.intended]);
        };
      }),
    reportUrl.split("/report/")[1],
  );
  step(`  kept: ${JSON.stringify(kept)}`);
}
await browser.close();
