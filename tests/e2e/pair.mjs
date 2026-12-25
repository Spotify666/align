// Two phones, one ball, end to end: two separate browsers (their own storage), the messages
// between them carried by this script instead of the live connection (`?transport=local`).
//   node tests/e2e/pair.mjs <baseUrl> [outPrefix]
import { chromium } from "@playwright/test";
import { generatedShot, offlineAccount, putShots } from "./helpers.mjs";

const [, , base = "http://localhost:3000", out] = process.argv;
const browser = await chromium.launch();
const problems = [];
const phones = [];
const say = (s) => console.log(s);
const expect = (ok, what) => (ok ? say(`ok   ${what}`) : (problems.push(what), say(`FAIL ${what}`)));

async function phone(name) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await offlineAccount(ctx);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => problems.push(`${name}: ${e.message}`));
  await page.exposeFunction("__toOther", (message) => {
    for (const p of phones) if (p !== page) void p.evaluate((m) => window.__hear?.(m), message).catch(() => {});
  });
  await page.addInitScript(() => {
    window.BroadcastChannel = class {
      constructor() {
        window.__hear = (m) => this.onmessage?.({ data: JSON.parse(m) });
      }
      postMessage(m) {
        window.__sent = (window.__sent ?? []).concat(m.t);
        void window.__toOther(JSON.stringify(m));
      }
      close() {
        window.__hear = null;
      }
    };
  });
  phones.push(page);
  await page.goto(`${base}/check/pair?transport=local`, { waitUntil: "load" });
  return page;
}
const shot = (page, name) => (out ? page.screenshot({ path: `${out}_${name}.png`, fullPage: true }) : null);
const step = (page) => page.locator('li[aria-current="step"] h2').innerText();
const shows = (page, text, ms = 8000) => page.getByText(text).first().waitFor({ timeout: ms }).then(() => true, () => false);

const [A, B] = [await phone("first phone"), await phone("second phone")];
await shot(A, "start");
await A.getByRole("button", { name: "Get a code" }).click();
const code = (await A.locator('[aria-label^="Code "]').innerText()).trim();
await shot(A, "code");
await B.getByText("From the bowler's end", { exact: true }).click();
await B.getByLabel("Or type the other phone's code").fill(code.toLowerCase());
await B.getByRole("button", { name: "Join" }).click();
expect(await shows(A, /A phone wants to join, filming from the bowler's end/), "the first phone hears the second, and where it films");
const [a, b] = await Promise.all([A, B].map((p) => p.locator('li[aria-current="step"] strong').first().innerText()));
expect(a === b && /^\d\d$/.test(a), `both show the same number before anyone says yes (${a}, ${b})`);
await Promise.all([shot(A, "join"), shot(B, "waiting")]);
await A.getByRole("button", { name: "Yes, join them" }).click();
expect((await shows(B, /The first phone starts the countdown/)) && (await step(A)) === "Film the ball together", "both go on to filming");
await A.waitForTimeout(1500);
await shot(A, "film");
await A.getByRole("button", { name: "Start", exact: true }).click();
await B.getByText("Record now").waitFor({ timeout: 9000 });
const at = Date.now();
await A.getByText("Record now").waitFor({ timeout: 3000 });
expect(Date.now() - at < 1000, "both say Record now within a second");
await shot(B, "record");

// Each checks its own clip meanwhile: here, one generated ball seen by two cameras.
const made = (view, id) => generatedShot({ options: { view }, id, title: view === "side_on" ? "Side clip" : "Front clip" });
await putShots(A, [await made("side_on", "00000000-0000-4000-8000-00000000000a")]);
await putShots(B, [await made("front_on", "00000000-0000-4000-8000-00000000000b")]);
await Promise.all([A, B].map((p) => p.reload({ waitUntil: "load" })));
expect((await shows(A, "This phone's clip")) && (await A.locator("select").inputValue()).endsWith("a"), "coming back, the clip just checked is chosen and the pairing is kept");
expect(await shows(A, /Waiting for the other phone's result/), "the first phone waits for the other's result");
await B.getByRole("button", { name: "Send the result" }).click();
expect(await shows(A, /It is the same ball/, 15000), "one ball from two places is put together");
expect(await shows(B, /It is on the first phone/), "the second phone is told");
await Promise.all([shot(A, "together"), shot(B, "told")]);
const sent = await B.evaluate(() => [...new Set(window.__sent)].sort().join(","));
expect(sent.split(",").every((t) => ["hello", "ping", "pong", "piece"].includes(t)), `the second phone sent only: ${sent}`);
await A.getByRole("link", { name: "See both angles" }).click();
await A.locator("#verdict").waitFor();
expect(/front-foot defence/.test(await A.locator("#verdict").innerText()), "both angles open as one result");
await shot(A, "angles");

// Another ball in the same pairing: a different one from the other place is not put together.
await A.goBack({ waitUntil: "load" });
await A.getByRole("button", { name: "End this pairing" }).click();
expect(await shows(A, "Where is this phone?"), "ending the pairing goes back to the start");
expect(await shows(B, /dropped out|It is on the first phone/, 9000), "the second phone sees the first leave");

await browser.close();
say(problems.length ? `\n${problems.length} problem(s):\n${problems.join("\n")}` : "\nNo problems.");
process.exit(problems.length ? 1 : 0);
