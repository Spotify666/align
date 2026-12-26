// End-to-end check of the optional second angle in Chromium: analyse one clip, tap "Add the …
// angle of this ball" on its report, analyse the other clip, and land on the combined view.
//   node tests/e2e/two-angles.mjs <baseUrl> <first-clip> <second-clip> <outPrefix>
// SHOT=back analyses both as back-foot defences; COLOR=light uses the daylight theme. A second clip
// from the wrong angle (or one whose angle isn't detected) is refused: the script prints it and stops.
import { chromium } from "@playwright/test";
import { answered, follow, SOFT_GL } from "./helpers.mjs";
const [, , base, first, second, out] = process.argv;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: SOFT_GL });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
if (process.env.POSE_DELEGATE) await ctx.addInitScript((d) => localStorage.setItem("align:pose-delegate", d), process.env.POSE_DELEGATE);
await answered(ctx);
if (process.env.COLOR) await ctx.addInitScript((t) => localStorage.setItem("align.theme", t), process.env.COLOR);
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
const t0 = Date.now();
const step = (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${s}`);
const shot = (name) => page.screenshot({ path: `${out}_${name}.png` });

/** Chooses a clip on the check page and follows it to its report (or the combined view). */
async function analyse(file, until) {
  await page.locator("input[type=file]").first().setInputFiles(file);
  const stopped = await follow(page, until);
  if (!stopped) return;
  step(`refused: ${stopped.slice(0, 340)}`);
  await shot("refused");
  await browser.close();
  process.exit(0);
}

await page.goto(`${base}/check${process.env.SHOT === "back" ? "?shot=back" : ""}`, { waitUntil: "load" });
await analyse(first, /\/report\//);
await page.locator("#verdict").waitFor();
const firstUrl = page.url();
step(`first report: ${await page.locator("#verdict").innerText()}`);
const add = page.getByRole("link", { name: /Add the (front|side) angle of this ball/ });
step(`offer: ${await add.innerText()}`);
await shot("first");
await add.click();
await page.waitForURL(/angle=/);
await page.getByText(/Other angle for/).waitFor();
step(`note: ${(await page.getByText(/Other angle for/).innerText()).replace(/\s+/g, " ")}`);
await shot("add");
await analyse(second, /\/angles\?/);
await page.locator("#verdict").waitFor();
step(`combined: ${await page.locator("#verdict").innerText()} | ${(await page.getByRole("list", { name: "Summary" }).innerText().catch(() => "")).replace(/\s+/g, " ")}`);
await shot("combined");
const each = page.locator("details", { has: page.locator("summary", { hasText: "Each check" }) }).first();
await each.locator("summary").first().click();
await page.waitForTimeout(500);
step(`checks: ${(await each.innerText().catch(() => "none")).replace(/\s+/g, " ").slice(0, 700)}`);
await each.screenshot({ path: `${out}_combined_details.png` });
// The first report now offers both angles together.
await page.goto(firstUrl, { waitUntil: "load" });
await page.locator("#verdict").waitFor();
step(`first report now offers: ${await page.getByRole("link", { name: /See both angles together/ }).count()}`);
await page.getByRole("button", { name: /^Comparison/ }).click();
await page.waitForTimeout(800);
step(`under Comparison: ${(await page.locator('section[aria-labelledby="both-h"]').innerText().catch(() => "none")).replace(/\s+/g, " ").slice(0, 300)}`);
// Only two angles per ball: asking for a third shows that both are already there.
const firstId = firstUrl.split("/report/")[1];
await page.goto(`${base}/check?angle=${firstId}`, { waitUntil: "load" });
await page.waitForTimeout(800);
step(`third clip offered: ${await page.getByText(/Other angle for/).count()} · already both: ${await page.getByText(/This ball already has both angles/).count()}`);
await browser.close();
