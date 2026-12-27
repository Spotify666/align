// Two phones, one ball, end to end: the app opened by two separate browsers, over a stand-in for the
// live connection (scripts/checks/realtime.mjs) that speaks its protocol and can do to a phone what a
// field does: cut it off, put it to sleep, lose a message.
//   npm run check:pair                             starts the built app itself
//   node tests/e2e/pair.mjs <baseUrl> [outPrefix]
import { spawn } from "node:child_process";
import { chromium } from "@playwright/test";
import { phone as opened, standIn } from "../../scripts/checks/realtime.mjs";
import { generatedShot, putShots } from "./helpers.mjs";

const [, , given, out] = process.argv;
const base = given ?? "http://localhost:3112";
const server = given ? null : spawn("npx", ["next", "start", "-p", "3112"], { stdio: "ignore", detached: true });
for (let i = 0; i < 60 && !(await fetch(base).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 500));
const live = await standIn();
const browser = await chromium.launch();
const problems = [];
const expect = (ok, what) => {
  if (!ok) problems.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};
async function phone(name) {
  const at = await opened(base, live, name);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(9000);
  page.on("pageerror", (e) => problems.push(`${name}: ${e.message}`));
  await page.goto(`${at.url}/check/pair`, { waitUntil: "load" });
  return Object.assign(page, { at, named: name });
}
const picture = (page, name) => (out ? page.screenshot({ path: `${out}_${name}.png`, fullPage: true }) : null);
const step = (page) => page.locator('li[aria-current="step"] h2').innerText();
const shows = (page, text, ms = 9000) => page.getByText(text).first().waitFor({ timeout: ms }).then(() => true, () => false);
const press = (page, name) => page.getByRole("button", { name, exact: true }).click();
const number = (page) => page.locator('li[aria-current="step"] strong').innerText();
const codeOf = async (page) => (await page.locator('[aria-label^="Code "]').innerText()).trim();
// Two phones film the one shot, each with a tracker that trembles in its own way.
const made = (view, id, key) => generatedShot({ key, options: { view, seed: view === "side_on" ? 101 : 501 }, id, title: view === "side_on" ? "Side clip" : "Front clip", session: { intended: null } });
// Every real clip has sound, and it goes with the result as how sharply it rose, a hundred times a second (`packSound`).
// What a ball sounds like, as one phone hears it: at its own loudness, with its own hiss. Movement alone can't always tell
// (a short, compact defence under a trembling tracker reads 0.92 to 0.96 against a limit of 0.95).
const chance = (n) => Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1;
const heard = (ball, phone) => Buffer.from(Uint8Array.from({ length: 200 }, (_, i) => Math.round(25 * (0.8 + 0.3 * phone) * (chance(i + 1 + 1000 * ball) + 0.25 * chance(i + 1 + 5000 * phone))))).toString("base64");
const withSound = (page, id, sound) => page.evaluate(([k, v]) => sessionStorage.setItem("aline.pair.sound", JSON.stringify({ ...JSON.parse(sessionStorage.getItem("aline.pair.sound") ?? "{}"), [k]: v })), [id, sound]);
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const [A, B, C] = await Promise.all(["first", "second", "third"].map(phone));

// ---------- Joining ----------
await press(A, "Get a code");
const code = await codeOf(A);
await picture(A, "code");
await B.getByLabel("Or type the other phone's code").fill("ABC");
await press(B, "Join");
expect(await shows(B, "A code is 6 letters and numbers."), "a code too short is said to be");
await B.getByLabel("Or type the other phone's code").fill("WWWWWW");
await press(B, "Join");
expect(await shows(B, "No phone answers to WWWWWW.", 12000), "a wrong code is said to be answered by nobody, not looked for without end");
await picture(B, "nobody");
await B.goto(`${B.at.url}/check/pair?code=${code}`, { waitUntil: "load" });
expect(await shows(A, "Does the other phone show this number?"), "the link the first phone sends joins by itself");
expect(await shows(B, "If the first phone shows this number, say yes there."), "the second is told what to do");
const [a, b] = [await number(A), await number(B)];
expect(a === b && /^\d\d$/.test(a), `both show the same number before anyone says yes (${a}, ${b})`);
expect(await shows(B, "This phone films from the bowler's end."), "the second phone takes the place the first one didn't");
await C.goto(`${C.at.url}/check/pair?code=${code}`, { waitUntil: "load" });
await C.waitForTimeout(2500);
expect((await number(A)) === a, "a third phone doesn't change the number while it is being compared");
await Promise.all([picture(A, "join"), picture(B, "waiting")]);
await press(A, "Yes, join them");
expect(await shows(B, "Get your camera ready."), "the second goes on to filming");
expect(await shows(C, "Two phones are already joined with this code."), "the third is told there is no room");
await picture(C, "taken");
await C.close();

// ---------- Filming ----------
await A.getByRole("button", { name: "Start", exact: true, disabled: false }).waitFor();
live.offline("second", true);
expect(await shows(A, /isn't answering/, 16000), "a phone that lost its network is said not to answer");
expect(await A.getByRole("button", { name: "Start", exact: true }).isDisabled(), "the count can't start for one phone alone");
expect(await shows(B, "This phone has no connection. Trying again…", 4000), "and that phone knows it");
await picture(B, "no_connection");
live.offline("second", false);
await A.locator('li[aria-current="step"] button:enabled', { hasText: "Start" }).waitFor({ timeout: 20000 });
expect(true, "its network back, it is joined again by itself");
let lost = 0;
live.lose = (from) => from === "first" && lost++ < 1; // the very message that starts the count
await press(A, "Start");
await picture(A, "count");
await B.getByText("Record now").waitFor({ timeout: 9000 });
const at = Date.now();
await A.getByText("Record now").waitFor({ timeout: 3000 });
expect(Date.now() - at < 1000 && lost > 0, "both say Record now within a second, though the first message was lost");
await picture(B, "record");
await press(A, "Filmed it");
expect((await shows(B, "Check my clip")) && (await step(A)) === "Check this phone's clip", "filmed on one, both go on to their clips");

// ---------- The clips: one generated ball seen by two cameras ----------
await A.getByRole("link", { name: "Check my clip" }).click();
expect(await shows(A, "Back to your two phones"), "while a clip is being checked there is a way back");
expect(await shows(B, /away from this page/), "the other phone is told this one is away, not that it dropped out");
await putShots(A, [await made("side_on", uuid(1))]);
await withSound(A, uuid(1), heard(1, 1));
await A.getByRole("link", { name: "Back to your two phones" }).click();
expect((await A.locator("select").inputValue()) === uuid(1), "coming back, the clip just checked is this phone's");
await putShots(B, [await made("front_on", uuid(2))]);
await withSound(B, uuid(2), heard(1, 2));
await B.reload({ waitUntil: "load" });
expect((await B.locator("select").inputValue()) === uuid(2), "a reload changes nothing");
// The first phone locked itself: the result waits for it.
live.dead("first", true);
await B.waitForTimeout(12000);
await press(B, "Send the result");
expect(await shows(B, "It goes as soon as the first phone is back. Keep this page open."), "a result waits for a phone that is asleep");
live.dead("first", false);
expect(await shows(A, "It is the same ball, so both angles are one result.", 45000), "awake again, one ball from two places is put together");
expect(await shows(B, /on the first phone/), "the second phone is told");
await Promise.all([picture(A, "together"), picture(B, "told")]);
const passed = await A.evaluate(() => new Promise((done) => (indexedDB.open("align").onsuccess = (e) => (e.target.result.transaction("analyses").objectStore("analyses").getAll().onsuccess = (r) => done(r.target.result.map((x) => `${x.id.slice(-1)}>${x.otherAngle?.slice(-1)}`).sort().join())))));
expect(passed === "1>2,2>1", `the two reports know each other (${passed})`);
await A.getByRole("link", { name: "See both angles" }).click();
await A.locator("#verdict").waitFor();
expect(/front-foot defence/.test(await A.locator("#verdict").innerText()), "both angles open as one result");
await picture(A, "angles");
await A.goBack();

// ---------- Another ball, and it is a different one from each place ----------
await press(A, "Film another ball");
expect((await shows(A, /tap Start/)) && (await shows(B, "Get your camera ready.")), "another ball takes both back to filming");
await A.waitForTimeout(1200);
await press(B, "Already filmed");
await A.getByText("Check my clip").waitFor();
expect((await A.locator("select").inputValue()) === "", "the last ball's clip isn't offered as this one's");
await putShots(A, [await made("side_on", uuid(3))]);
await putShots(B, [await made("front_on", uuid(4), "drive")]);
await Promise.all([withSound(A, uuid(3), heard(2, 1)), withSound(B, uuid(4), heard(3, 2))]);
await Promise.all([A, B].map((p) => p.reload({ waitUntil: "load" })));
await press(B, "Send the result");
expect((await shows(A, "They stay two reports.", 20000)) && (await shows(B, "They stay two reports.")), "two different balls are not put together, and both phones say so");
await picture(A, "apart");

await press(A, "End this pairing");
expect(await shows(A, "Where is this phone?"), "ending the pairing goes back to the start");
expect(await shows(B, "The other phone ended the pairing."), "and the other phone is told");

await browser.close();
if (server) process.kill(-server.pid);
console.log(problems.length ? `\n${problems.length} problem(s):\n${problems.join("\n")}` : "\nNo problems.");
process.exit(problems.length ? 1 : 0);
