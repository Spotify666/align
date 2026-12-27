// Accounts and coaching against the real server software (sign-in emails, access rules, file
// storage, account deletion), run on this machine: never the live project.
//   npm run check:account        starts all it needs, runs this, and clears up (scripts/checks/account.mjs)
//   node tests/e2e/account.mjs <site> <server> <mail> <database address>
// Three people, each in a browser of their own: a player, a coach, a player under 18. What a
// screen says is set beside what the database holds.
import { execFileSync } from "node:child_process";
import { chromium } from "@playwright/test";
import { generatedShot, putShots } from "./helpers.mjs";

const functions = process.env.FUNCTIONS; // the account's own functions, when they run apart from the server
const [, , base = "http://localhost:3150", server = "http://127.0.0.1:54321", mail = "http://127.0.0.1:54324", database = "postgresql://postgres:postgres@127.0.0.1:54322/postgres"] = process.argv;
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(server) || !/@(127\.0\.0\.1|localhost)[:/]/.test(database)) throw new Error("only ever against a server on this machine");
const problems = [];
const expect = (ok, what, got = "") => (ok ? console.log(`ok   ${what}`) : (problems.push(what), console.log(`FAIL ${what}${got ? `\n     ${String(got).slice(0, 400)}` : ""}`)));
const sql = (q) => execFileSync("psql", [database, "-Atc", q], { encoding: "utf8" }).trim();
const run = Date.now().toString(36);
const browser = await chromium.launch();

async function device(name, profile = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true });
  if (functions) await ctx.route(`${server}/functions/v1/**`, async (r) => (r.request().method() === "OPTIONS" ? r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } }) : r.fulfill({ response: await r.fetch({ url: functions }) })));
  const page = await ctx.newPage();
  page.setDefaultTimeout(12_000);
  page.on("pageerror", (e) => expect(false, `${name}: no page error`, e.message));
  page.on("response", (r) => r.url().startsWith(server) && r.status() >= 400 && console.log(`     (${name}: ${r.status()} ${r.request().method()} ${r.url().slice(server.length, server.length + 110)})`));
  await page.goto(`${base}/privacy`);
  await page.evaluate((p) => localStorage.setItem("align.profile.v1", JSON.stringify({ consentProcessing: true, handedness: "right", ageBand: "adult", ...p })), profile);
  return { name, ctx, page, main: () => page.locator("main").innerText() };
}
async function linkFor(email) {
  for (let i = 0; i < 40; i++) {
    const found = await (await fetch(`${mail}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    if (found.messages?.length) {
      const id = found.messages[0].ID, m = await (await fetch(`${mail}/api/v1/message/${id}`)).json();
      await fetch(`${mail}/api/v1/messages`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ IDs: [id] }) });
      return /href="([^"]+verify[^"]+)"/.exec(m.HTML)[1].replaceAll("&amp;", "&");
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no email for ${email}`);
}
async function askLink(d, email, next = "/profile") {
  await d.page.goto(`${base}/signin?next=${next}`);
  await d.page.getByLabel("Email").fill(email);
  await d.page.getByRole("button", { name: "Email me a link" }).click();
  await d.page.getByRole("heading", { name: "Check your email" }).waitFor();
  return linkFor(email);
}
async function signIn(d, email, next) {
  const link = await askLink(d, email, next);
  await d.page.goto(link);
  return link;
}
const row = (d, name) => d.page.locator("main button[aria-expanded], main summary", { hasText: name }).first();
const openRow = async (d, name) => {
  const r = row(d, name);
  await r.waitFor();
  if ((await r.getAttribute("aria-expanded")) !== "true") await r.click();
};
const says = (d, text) => d.page.getByText(text).first().waitFor().then(() => true, () => false);
const uid = (email) => sql(`select id from auth.users where email = '${email}'`);
async function shot(d, over = {}) {
  const s = await generatedShot({ title: "Nets", at: "2026-12-20T10:00:00.000Z", ...over });
  delete s.stored.payload.demo;
  s.stored.payload.demo = false;
  await d.page.goto(`${base}/privacy`);
  await putShots(d.page, [s]);
  await d.page.evaluate(async ([id, frames]) => {
    const c = Object.assign(document.createElement("canvas"), { width: 64, height: 64 });
    c.getContext("2d").fillRect(0, 0, 40, 40);
    const blob = await new Promise((r) => c.toBlob(r, "image/webp"));
    const db = await new Promise((r) => { const q = indexedDB.open("align"); q.onsuccess = () => r(q.result); });
    await new Promise((r) => { const t = db.transaction("keyframes", "readwrite"); for (const f of frames) t.objectStore("keyframes").put(blob, `${id}:${f}`); t.oncomplete = r; });
    db.close();
  }, [s.stored.id, s.stored.payload.evidence_frames]);
  return s.stored.id;
}
async function save(d, id) {
  await d.page.goto(`${base}/report/${id}`);
  await d.page.getByRole("button", { name: "Save to account" }).click();
  const agree = d.page.getByRole("button", { name: "Agree and save" });
  const saved = d.page.getByText("Saved to your account");
  await agree.or(saved).first().waitFor();
  if (await agree.isVisible()) await agree.click();
  return saved.waitFor().then(() => true, () => false);
}
{
  // A site left over from an earlier build shows its pages and never comes alive: say so at once.
  const d = await device("anyone");
  await d.page.goto(`${base}/signin`);
  await d.page.getByLabel("Email").waitFor().catch(() => { throw new Error("the site's own code didn't load: is it the build that is running?"); });
  await d.ctx.close();
}
async function step(name, f) {
  console.log(`\n${name}`);
  try { await f(); } catch (e) { expect(false, `${name}: carried through`, e.message); }
}
const P = `player.${run}@example.com`, C = `coach.${run}@example.com`, K = `kid.${run}@example.com`;
const player = await device("player"), coach = await device("coach"), kid = await device("kid", { ageBand: "13_15" });
let id, code;

await step("Signing in", async () => {
  id = await shot(player);
  await player.page.goto(`${base}/report/${id}`);
  await player.page.getByRole("link", { name: "Save to account" }).click();
  const link = await signIn(player, P, `/report/${id}`);
  await player.page.locator("#verdict").waitFor();
  expect(player.page.url().endsWith(`/report/${id}`), "the emailed link comes back to the report it was asked from", player.page.url());
  const other = await device("someone else");
  await other.page.goto(link);
  expect(/already used|expired/.test(await other.main()), "a link used twice says so", await other.main());
  const elsewhere = await askLink(other, `other.${run}@example.com`);
  const third = await device("another browser");
  await third.page.goto(elsewhere);
  expect(/in the browser you asked from/.test(await third.main()), "a link opened in another browser says what to do", await third.main());
  await other.ctx.close(); await third.ctx.close();
});

await step("Saving a shot", async () => {
  expect(await save(player, id), "it says it is saved", await player.main());
  expect(sql(`select status from analyses where id='${id}'`) === "valid", "the shot is in the account");
  expect(+sql(`select count(*) from storage.objects where name like '%${id}%'`) > 2, "with its tracked points and pictures");
  const phone2 = await device("player's second phone");
  await signIn(phone2, P, "/sessions");
  expect(await says(phone2, "In your account"), "a second phone lists it", await phone2.main());
  await phone2.page.getByRole("link", { name: /Nets/ }).click();
  await phone2.page.locator("#verdict").waitFor();
  expect((await phone2.page.locator("#verdict").innerText()) === (await player.page.locator("#verdict").innerText()), "and gives the same answer");
  await openRow(player, "Name and notes");
  await player.page.getByLabel("Name").fill("Tuesday, off spin");
  await player.page.getByLabel(/^Notes/).fill("Felt late.");
  await player.page.getByLabel(/^Tags/).click();
  await says(player, "Saved.");
  await player.page.waitForTimeout(800);
  await phone2.page.goto(`${base}/sessions`);
  expect(await says(phone2, "Tuesday, off spin"), "a new name given on one phone shows on the other", await phone2.main());
  await phone2.ctx.close();
});

await step("A save that broke half way, tried again", async () => {
  await player.page.goto(`${base}/privacy`);
  const again = await shot(player, { title: "Broken off", options: { seed: 7 } });
  await player.page.route(`${server}/rest/v1/analysis_payloads*`, (r) => r.abort(), { times: 1 });
  await player.page.goto(`${base}/report/${again}`);
  await player.page.getByRole("button", { name: "Save to account" }).click();
  await player.page.getByRole("alert").filter({ hasText: /./ }).first().waitFor();
  console.log(`     says: ${(await player.page.locator("main [role=alert]").allInnerTexts()).join(" / ")}`);
  await player.page.getByRole("button", { name: "Save to account" }).click();
  expect(await says(player, "Saved to your account"), "the second try saves it", (await player.page.locator("main [role=alert]").allInnerTexts()).join());
  expect(sql(`select count(*) from analysis_payloads where analysis_id='${again}'`) === "1", "whole");
});

await step("A coach's code", async () => {
  await signIn(coach, C, "/coach");
  await coach.page.getByRole("button", { name: "Make a code" }).click();
  await coach.page.locator("p.select-all").waitFor();
  code = (await coach.page.locator("p.select-all").innerText()).trim();
  await player.page.goto(`${base}/profile`);
  await openRow(player, "Name, height and body");
  await player.page.getByLabel("Name", { exact: true }).fill("Asha");
  await openRow(player, "Your coach");
  await player.page.getByLabel("Coach's code").fill("nonsense");
  await player.page.getByRole("button", { name: "Link coach" }).click();
  expect(await says(player, "That code didn't work"), "a wrong code says so");
  await player.page.getByLabel("Coach's code").fill(` ${code.toUpperCase()} `);
  await player.page.getByRole("button", { name: "Link coach" }).click();
  expect(await says(player, /^Linked\. Your coach/), "the right one links, typed in capitals", await player.main());
});

await step("The coach answers", async () => {
  await coach.page.goto(`${base}/coach?shot=${id}`);
  expect(await says(coach, "Asha"), "the coach sees the player by name", await coach.main());
  await coach.page.getByLabel("Your words for Asha").fill("Nose over the toe.");
  await coach.page.getByText("Yes", { exact: true }).click();
  await coach.page.getByLabel("Main thing to work on").selectOption({ index: 1 });
  await coach.page.getByLabel(/^A drill/).fill("Mirror drill, 3 sets of 10");
  await coach.page.getByLabel(/^Check again by/).fill("2027-01-10");
  await coach.page.getByRole("link", { name: "Open the report" }).click();
  await coach.page.locator("#verdict").waitFor();
  await coach.page.getByRole("link", { name: "Answer this shot" }).click();
  await coach.page.getByRole("button", { name: "Send to Asha" }).click();
  expect(await says(coach, "Sent. Asha sees it with their report."), "it is sent", await coach.main());
  await player.page.goto(`${base}/report/${id}`);
  await openRow(player, "From your coach");
  await says(player, "Check again by");
  expect(/Nose over the toe/.test(await player.main()) && /10 January/.test((await player.main()).replace(/January 10/, "10 January")), "the player reads it, with the day to check again", await player.main());
  await player.page.getByRole("button", { name: "Mark done" }).click();
  await player.page.getByRole("button", { name: "Done", exact: true }).waitFor();
  await coach.page.goto(`${base}/coach`);
  await openRow(coach, "Drills you've set");
  expect(await says(coach, /^Done$/), "the coach sees the drill done");
  await openRow(coach, "Reviewed");
  await openRow(coach, "Squads");
  await coach.page.getByLabel("New squad").fill("Under 15s");
  await coach.page.getByRole("button", { name: "Add it" }).click();
  await coach.page.locator("fieldset").filter({ hasText: "Under 15s" }).getByText("Asha").click();
  await coach.page.waitForTimeout(800);
  expect(sql(`select count(*) from squad_members where player_id='${uid(P)}'`) === "1", "a player goes into a squad");
  await openRow(coach, "History");
  console.log(`     coach's history: ${(await coach.page.locator("li.py-3:has(span.text-sm)").allInnerTexts()).map((x) => x.split("\n")[0]).slice(0, 9).join(" | ")}`);
  const [file] = await Promise.all([coach.page.waitForEvent("download"), coach.page.getByRole("button", { name: "Download as a spreadsheet" }).click()]);
  const text = await (await import("node:fs/promises")).readFile(await file.path(), "utf8");
  expect(/Nose over the toe/.test(text) && /Mirror drill/.test(text) && /Asha/.test(text), "the spreadsheet holds it all", text);
});

await step("Notes between them", async () => {
  await player.page.goto(`${base}/report/${id}`);
  await openRow(player, "Notes with your coach");
  await player.page.getByLabel("Your note").fill("Was it the ball or me?");
  await player.page.getByRole("button", { name: "Send", exact: true }).click();
  await says(player, "You,");
  await coach.page.goto(`${base}/report/${id}`);
  await openRow(coach, "Notes with your player");
  expect(await says(coach, "Was it the ball or me?"), "the coach reads the player's note");
  await coach.page.getByLabel("What kind?").selectOption("drill_assignment");
  await coach.page.getByLabel("Which one?").selectOption({ index: 1 });
  await coach.page.getByRole("button", { name: "Send", exact: true }).click();
  expect(await says(coach, /^A drill to do:/), "and answers with a drill", await coach.main());
});

await step("What the player can see and undo", async () => {
  await player.page.goto(`${base}/profile`);
  await openRow(player, "History");
  const log = (await player.page.locator("li:has(span.num)").allInnerTexts()).map((x) => x.split("\n")[0]);
  console.log(`     player's history: ${log.slice(0, 12).join(" | ")}`);
  expect(!log.some((x) => /^(Insert|Update|Delete)$/i.test(x)), "their history is in words", log.join(" | "));
  await openRow(player, "What you share");
  await player.page.getByLabel(/Share with my coaches/).click();
  await player.page.waitForTimeout(800);
  await coach.page.goto(`${base}/coach`);
  await coach.page.waitForTimeout(1500);
  expect(!/Nets|off spin|to look at/.test(await coach.main()), "a player who stops sharing is gone from the coach's list", await coach.main());
  await coach.page.goto(`${base}/report/${id}`);
  expect(await says(coach, "This report isn't here"), "and their report with it", await coach.main());
  await coach.page.goto(`${base}/coach`);
  await coach.page.waitForTimeout(1200);
  console.log(`     coach now reads: ${(await coach.main()).replace(/\s+/g, " ").slice(0, 260)}`);
});

await step("Under 18", async () => {
  const kidShot = await shot(kid, { title: "Kid", options: { seed: 9 } });
  await signIn(kid, K, "/profile");
  await openRow(kid, "Your coach");
  await kid.page.getByLabel("Coach's code").fill(code);
  expect(await kid.page.getByRole("button", { name: "Link coach" }).isDisabled(), "no link before a parent agrees");
  await kid.page.getByLabel(/A parent or guardian agreed to me sharing/).click();
  await kid.page.getByRole("button", { name: "Link coach" }).click();
  expect(await says(kid, /^Linked\. Your coach/), "a link once one has", await kid.main());
  expect(await save(kid, kidShot), "and their shot is saved", await kid.main());
  await coach.page.goto(`${base}/coach?shot=${kidShot}`);
  expect(await coach.page.locator(`#shot-${kidShot}`).waitFor().then(() => true, () => false), "the coach sees it", await coach.main());
  await kid.page.goto(`${base}/profile`);
  await openRow(kid, "What you share");
  await kid.page.getByLabel(/^A parent or guardian agreed\s*Needed/).click();
  await kid.page.waitForTimeout(800);
  await coach.page.goto(`${base}/coach?shot=${kidShot}`);
  await coach.page.waitForTimeout(1500);
  expect((await coach.page.locator(`#shot-${kidShot}`).count()) === 0, "and no longer once the parent's yes is taken back");
  // Said to be 13 to 15 on the phone before the account ever existed.
  const late = `late.${run}@example.com`, d = await device("kid who never links by hand", { ageBand: "13_15" });
  await signIn(d, late, "/profile");
  await d.page.waitForTimeout(800);
  expect(sql(`select coalesce((select is_minor from profiles where id='${uid(late)}')::text, 'no row')`) === "true", "the account knows its owner is under 18 from the first sign-in", sql(`select row_to_json(p) from profiles p where id='${uid(late)}'`));
  await d.ctx.close();
});

await step("Comparing with others", async () => {
  await player.page.goto(`${base}/report/${id}`);
  await openRow(player, "Comparison");
  await player.page.getByText("Let other batters compare").click();
  await player.page.getByLabel("Name to show").fill("Asha from the nets");
  await player.page.getByRole("button", { name: "Share", exact: true }).last().click();
  expect(await says(player, "Your shot is shared."), "a shot is shared for others to compare with", await player.main());
  const own = await shot(coach, { title: "Coach's own", options: { seed: 3 } });
  await coach.page.goto(`${base}/report/${own}`);
  await openRow(coach, "Comparison");
  expect(await says(coach, "Asha from the nets"), "another player can compare with it", await coach.main());
  expect(!sql(`select row_to_json(s) from shot_profiles s where analysis_id='${id}'`).includes("@"), "and it carries no email");
  await player.page.getByRole("button", { name: "Stop sharing" }).click();
  await player.page.getByText("Let other batters compare").waitFor();
  expect(sql(`select count(*) from shot_profiles where analysis_id='${id}'`) === "0", "and it can be taken back");
});

await step("More than one coach, and leaving one", async () => {
  await player.page.goto(`${base}/profile`);
  await openRow(player, "What you share");
  await player.page.getByLabel(/Share with my coaches/).click();
  await openRow(player, "Your coach");
  await player.page.waitForTimeout(600);
  await coach.page.goto(`${base}/coach`);
  expect(await says(coach, "Asha"), "sharing again brings the shots back");
  await player.page.getByRole("button", { name: "Unlink" }).click();
  expect(await says(player, "Unlinked."), "a player can leave a coach");
  await coach.page.goto(`${base}/coach`);
  await coach.page.waitForTimeout(1500);
  expect(!/Asha/.test(await coach.main()), "who then sees nothing of theirs", await coach.main());
});

await step("A second phone that was told nothing", async () => {
  const blank = await device("player's new phone", { ageBand: null });
  await signIn(blank, P, "/profile");
  await openRow(blank, "Name, height and body");
  await blank.page.waitForFunction(() => document.querySelector("input[autocomplete=name]")?.value === "Asha").catch(() => {});
  expect((await blank.page.getByLabel("Name", { exact: true }).inputValue()) === "Asha", "it knows the player's name");
  await blank.page.getByText("Left-handed").click();
  await blank.page.waitForTimeout(700);
  expect(sql(`select display_name || ' ' || handedness from profiles where id='${uid(P)}'`) === "Asha left", "changing one thing there keeps the rest", sql(`select row_to_json(p) from profiles p where id='${uid(P)}'`));
  await blank.page.goto(`${base}/report/${id}`);
  await blank.page.locator("#verdict").waitFor();
  await openRow(blank, "Name and notes");
  expect((await blank.page.getByLabel(/^Notes/).inputValue()) === "Felt late.", "the player's own notes are there");
  await blank.page.getByLabel("Name", { exact: true }).fill("Named on the new phone");
  await blank.page.getByLabel(/^Tags/).click();
  await says(blank, "Saved.");
  await player.page.goto(`${base}/sessions`);
  expect(await says(player, "Named on the new phone"), "and a name given there reaches the first one", await player.main());
  await player.page.goto(`${base}/report/${id}`);
  expect(await says(player, /Named on the new phone/), "in the report too");
  await blank.ctx.setOffline(true);
  await blank.page.getByLabel("Name", { exact: true }).fill("No signal");
  await blank.page.getByLabel(/^Tags/).click();
  expect(await says(blank, "It couldn't be saved."), "without a connection it says a name wasn't saved");
  await blank.ctx.close();
  await player.ctx.route(`${server}/rest/**`, (r) => r.abort());
  await player.page.reload();
  await openRow(player, "Name and notes");
  await player.page.getByLabel("Name", { exact: true }).fill("Written on the bus");
  await player.page.getByLabel(/^Tags/).click();
  expect(await says(player, /reaches your account the next time/), "on the first phone it is kept, and says it has yet to reach the account");
  await player.ctx.unroute(`${server}/rest/**`);
  await player.page.reload();
  await player.page.waitForTimeout(1500);
  expect(sql(`select title from analyses where id='${id}'`) === "Written on the bus", "and it does, on the next visit", sql(`select title from analyses where id='${id}'`));
});

await step("A report when the account can't be reached", async () => {
  const phone = await device("a phone with a poor signal");
  await signIn(phone, P, "/sessions");
  await phone.ctx.route(`${server}/rest/**`, (r) => r.abort());
  await phone.page.goto(`${base}/report/${id}`);
  expect(await phone.page.getByText("Couldn't reach your account").waitFor({ timeout: 25_000 }).then(() => true, () => false), "it says the account wasn't reached, not that the report is gone", await phone.main());
  await phone.ctx.close();
});

await step("Taking it away", async () => {
  await player.page.goto(`${base}/profile`);
  const [file] = await Promise.all([player.page.waitForEvent("download"), player.page.getByRole("button", { name: "Download my data" }).click()]);
  const all = JSON.parse(await (await import("node:fs/promises")).readFile(await file.path(), "utf8"));
  expect(all.cloud?.analyses?.length === 2 && all.cloud.coach_assessments.length === 1 && all.local.length === 2, "the download holds the account and the device", JSON.stringify(Object.fromEntries(Object.entries(all.cloud ?? {}).map(([k, v]) => [k, v.length]))));

  // Signed out, a saved shot is deleted.
  await player.page.getByRole("button", { name: "Sign out" }).click();
  await player.page.getByRole("link", { name: "Sign in" }).waitFor();
  await player.page.goto(`${base}/report/${id}`);
  await player.page.getByRole("button", { name: "Delete", exact: true }).click();
  await player.page.getByRole("button", { name: "Delete it" }).click();
  await player.page.waitForTimeout(2500);
  const left = sql(`select count(*) from analyses where id='${id}'`), here = await player.page.evaluate((x) => new Promise((r) => { const q = indexedDB.open("align"); q.onsuccess = () => { const g = q.result.transaction("analyses").objectStore("analyses").get(x); g.onsuccess = () => r(!!g.result); }; }), id);
  expect(left === "0" || here, "deleting while signed out never says it is gone from the account when it isn't", `in the account: ${left}, on the phone: ${here}; ${(await player.main()).slice(0, 300)}`);

  expect(left === "1" && here && /Sign in, or check your connection/.test(await player.main()), "nothing is deleted, and it says why");

  await signIn(player, P, "/profile");
  await player.page.getByRole("button", { name: "Delete my account" }).click();
  await player.page.getByRole("button", { name: "Delete my account" }).last().click();
  await player.page.waitForURL(`${base}/`).catch(() => {});
  await player.page.waitForTimeout(500);
  expect(!uid(P), "the account is gone", await player.main().catch(() => ""));
  expect(sql(`select count(*) from storage.objects where owner_id not in (select id::text from auth.users)`) === "0", "and every file with it");
  const mine = await player.page.evaluate(() => new Promise((r) => { const q = indexedDB.open("align"); q.onsuccess = () => { const g = q.result.transaction("analyses").objectStore("analyses").getAll(); g.onsuccess = () => r(g.result.map((a) => a.id)); }; }));
  expect(mine.length === 2, "the shots stay on the phone");
  for (const kept of mine) {
    await player.page.goto(`${base}/report/${kept}`);
    await player.page.locator("#verdict").waitFor();
    expect(!/Saved to your account/.test(await player.main()), "a shot left on the phone no longer says it is in an account");
  }
});

await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s):\n${problems.join("\n")}` : "\nNo problems.");
process.exit(problems.length ? 1 : 0);
