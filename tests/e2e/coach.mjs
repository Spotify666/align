// A coach reads a player's shared shot and answers it, and the player opens the same report on a
// second device. The account's server is answered by this script.
//   node tests/e2e/coach.mjs <baseUrl> [outPrefix]
import { chromium } from "@playwright/test";
import { answer, generatedShot, settle, signedIn, tenShots } from "./helpers.mjs";

const [, , base = "http://localhost:3000", out] = process.argv;
const ID = "00000000-0000-4000-8000-0000000000c1", PLAYER = "a1000000-0000-4000-8000-000000000001", COACH = "c0000000-0000-4000-8000-000000000000";
const problems = [];
const expect = (ok, what) => (ok ? console.log(`ok   ${what}`) : (problems.push(what), console.log(`FAIL ${what}`)));

const shared = await generatedShot({ key: "valid_ffd", id: ID, at: "2026-12-20T10:00:00.000Z", title: "Nets" });
delete shared.stored.payload.demo; // read as a real clip's result is
const browser = await chromium.launch();

/** Someone signed in, on a device that already holds ten shots of their own. */
async function person(name, uid, ageBand) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const who = signedIn(base, uid, `${name}@example.com`);
  await ctx.addCookies([who.cookie]);
  const wrote = [];
  await ctx.route(/supabase\.co/, (route) => {
    const req = route.request(), path = new URL(req.url()).pathname;
    const single = (req.headers().accept ?? "").includes("vnd.pgrst.object");
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method())) {
      wrote.push({ table: path.split("/").pop(), row: JSON.parse(req.postData() || "null") });
      return answer(route, single ? {} : []);
    }
    if (path.endsWith("/auth/v1/user")) return answer(route, who.user);
    if (path.includes("/tracks/")) return route.fulfill({ status: 200, contentType: "application/octet-stream", body: Buffer.from(shared.tracks, "base64") });
    const rows = {
      coach_links: uid === COACH ? [{ player_id: PLAYER, coach_id: COACH, status: "active" }] : [],
      profiles: [{ id: PLAYER, display_name: "Asha" }],
      analyses: [{ id: ID, title: "Nets", recorded_at: "2026-12-20T10:00:00Z", owner_id: PLAYER, status: "valid", capture_confidence: 0.9, requested_shot: "front_foot_defence" }],
      analysis_payloads: [{ payload: shared.stored.payload }],
      observations: [{ storage_path: `${PLAYER}/${ID}.bin` }],
    }[path.split("/").pop()] ?? [];
    return answer(route, single ? rows[0] ?? null : rows);
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => problems.push(`${name}: ${e.message}`));
  await settle(page, base, { ageBand, shots: await tenShots() });
  return { page, wrote, close: () => ctx.close() };
}
const row = (page, name) => page.locator("main button[aria-expanded]", { hasText: name });
const read = (page) => page.locator("main").innerText();

const coach = await person("coach", COACH, "u13");
{
  const { page, wrote } = coach;
  await page.goto(`${base}/coach`, { waitUntil: "load" });
  await page.locator("summary", { hasText: "Asha" }).first().click();
  await page.getByLabel("Your words for Asha").fill("Nose over the toe.");
  await page.getByRole("link", { name: "Open the report" }).click();
  await page.locator("#verdict").waitFor();
  expect(await page.getByRole("link", { name: "Answer this shot" }).isVisible(), "the coach's next step is to answer the shot");
  expect((await row(page, "Evidence").count()) === 1, "a coach reads a child's report as an adult does");
  expect((await page.getByRole("button", { name: "Share", exact: true }).count()) + (await row(page, "Progress").count()) === 0, "a player's result isn't the coach's to share, and no progress of the coach's own shows");
  if (out) await page.screenshot({ path: `${out}_report.png`, fullPage: true });
  await row(page, "Comparison").click();
  await page.getByText("How close is this shot?").waitFor();
  await page.waitForTimeout(1200);
  expect(!/Your other shots|Let other batters compare/.test(await read(page)), "the coach's own shots aren't set beside the player's");
  await page.getByRole("link", { name: "Answer this shot" }).click();
  const words = page.getByLabel("Your words for Asha");
  await words.waitFor();
  expect((await words.inputValue()) === "Nose over the toe.", "what was half written is still there");
  if (out) await page.screenshot({ path: `${out}_answer.png` });
  await page.getByRole("button", { name: "Send to Asha" }).click();
  await page.getByText("Sent. Asha sees it with their report.").waitFor();
  expect(wrote.length === 1 && wrote[0].table === "coach_assessments" && wrote[0].row.notes === "Nose over the toe.", "one answer is sent, and nothing of Aline's result with it");
}
await coach.close();

const player = await person("player", PLAYER, "13_15");
{
  const { page } = player;
  await page.goto(`${base}/report/${ID}`, { waitUntil: "load" });
  await page.locator("#verdict").waitFor();
  expect(await page.getByRole("button", { name: "Share", exact: true }).isVisible(), "the player can share their own result from any device they sign in on");
  await row(page, "Progress").click();
  await page.locator("#moved-h").waitFor({ timeout: 8000 }).catch(() => {});
  expect((await page.locator("#moved-h").count()) === 1, "and it is set against their own usual there");
  if (out) await page.screenshot({ path: `${out}_player.png`, fullPage: true });
}
await player.close();
await browser.close();
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("No problems.");
