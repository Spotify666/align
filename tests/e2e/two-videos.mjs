// End-to-end check of two videos of one ball (from the side and the front), chosen through "Other
// ways", "Two angles of one ball": a side slot and a front slot, each taking exactly one video (no
// picker on the page takes several videos, so a third can't be chosen). Aline sorts them by the
// camera angle it detects, checks they are the same ball from their sound or the movement, and shows
// them together; anything else is refused with the reason.
//   node tests/e2e/two-videos.mjs <baseUrl> <video,video> <outPrefix>
// SHOT=back analyses them as back-foot defences. RETRY=<video>: when the second video is
// refused, "Try another file" must bring back the two slots with the first video kept as
// checked; the other angle is chosen again (this video) and only it is analysed.
// POSE_DELEGATE=GPU|CPU forces the pose path.
import { chromium } from "@playwright/test";
import { answered, follow, SOFT_GL } from "./helpers.mjs";
const [, , base, list, out] = process.argv;
const files = list.split(",");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: SOFT_GL });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
if (process.env.POSE_DELEGATE) await ctx.addInitScript((d) => localStorage.setItem("align:pose-delegate", d), process.env.POSE_DELEGATE);
await answered(ctx);
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
const t0 = Date.now();
const step = (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${s}`);
const words = async (l) => (await l.innerText().catch(() => "none")).replace(/\s+/g, " ").trim();
const slots = page.locator('section[aria-labelledby="two-h"]');

await page.goto(`${base}/check${process.env.SHOT === "back" ? "?shot=back" : ""}`, { waitUntil: "load" });
await page.locator("summary", { hasText: "Other ways" }).click();
const way = page.getByRole("button", { name: /^Two angles of one ball/ });
step(`offered: ${await words(way)}`);
await way.click();
await slots.waitFor();
const many = await page.locator("input[type=file][multiple]").evaluateAll((els) => els.map((e) => e.accept));
step(`inputs taking several files: ${many.join(" | ") || "none"}`);
if (many.some((a) => /video/.test(a))) throw new Error("a video input takes several files");
await page.getByLabel("Choose the side video").setInputFiles(files[0]);
step(`after one: ${await words(slots.locator("[aria-live=polite]"))}`);
await page.getByLabel("Choose the front video").setInputFiles(files[1]);
await page.waitForTimeout(800);
step(`after two: ${await words(slots.locator("[aria-live=polite]"))}`);
await slots.screenshot({ path: `${out}_slots.png` });
await page.getByRole("button", { name: "Check both videos" }).click();

// Which of the two is running, and how both are shown while they do.
let seen = "";
let strips = 0;
const watch = async () => {
  const now = /Video \d of 2/.exec(await words(page.locator("[data-step=working]")))?.[0];
  if (!now || now === seen) return;
  step((seen = now));
  step(`  both: ${await words(page.getByRole("list", { name: "Your two videos" }))}`);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}_strip${++strips}.png` });
};
let stopped = await follow(page, /\/angles\?|\/report\//, () => {}, watch);
if (stopped) {
  step(`refused: ${stopped.slice(0, 300)}`);
  await page.screenshot({ path: `${out}_refused.png` });
  const retry = process.env.RETRY;
  if (retry && seen === "Video 2 of 2") {
    await page.getByRole("button", { name: "Try another file" }).click();
    await slots.waitFor();
    step(`back to the slots: ${(await words(slots)).slice(0, 300)}`);
    await slots.screenshot({ path: `${out}_retry.png` });
    await page.getByLabel(/^Choose the (front|side) video$/).setInputFiles(retry);
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: /^Check the (front|side) video$/ }).click();
    seen = "";
    stopped = await follow(page, /\/angles\?|\/report\//, () => {}, watch);
    if (stopped) step(`refused: ${stopped.slice(0, 300)}`);
  }
}
if (!stopped) {
  await page.locator("#verdict").waitFor({ timeout: 60000 });
  step(`${/\/angles\?/.test(page.url()) ? "combined" : "single report"}: ${await words(page.locator("#verdict"))} | ${await words(page.getByRole("list", { name: "Summary" }))}`);
  await page.screenshot({ path: `${out}_result.png` });
}
await browser.close();
