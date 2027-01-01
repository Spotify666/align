// Captures the pictures of the screen map (/design) from the running app:
//   npm run build && npx next start -p 3100
//   node scripts/design/capture.mjs      # every screen; ONLY=share,coach-1 for some of them
//   node scripts/design/pdf.mjs          # then the PDF, from /design/print
// Writes public/design/screens/<id>.jpg (ids: src/lib/screen-map.ts) at 540 px wide.
//
// Needs nothing set up, and everyone in it is made up: the shots come from the engine's own
// generator and are put in a fresh browser's storage, every request to the account's server is
// answered here (players "Riya" and "Arjun", a reference "Test Player"), and the two phones are
// two browsers joined by this script. No one else's pictures are loaded.

import { mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";
import { phone as opened, standIn } from "../checks/realtime.mjs";
import { aModel, answer, generatedShot, offlineAccount, settle, signedIn, tenShots } from "../../tests/e2e/helpers.mjs";

const { chromium } = await import("playwright").catch(() => import(process.env.PLAYWRIGHT_PATH ?? "/opt/node22/lib/node_modules/playwright/index.mjs"));
const root = new URL("../../", import.meta.url).pathname;
const { SCREENS } = await createJiti(import.meta.url, { alias: { "@": `${root}src` } }).import(`${root}src/lib/screen-map.ts`);
const BASE = process.env.BASE ?? "http://localhost:3100";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../../public/design/screens");
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 540 / 390, isMobile: true, hasTouch: true, locale: "en-GB" };
const only = process.env.ONLY?.split(",");
mkdirSync(OUT, { recursive: true });

// A stand-in camera: a moving test picture, never a person.
const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
const made = new Set();
const shots = await tenShots();
const newest = shots.at(-1).stored.id;
const model = aModel();

/** A phone in someone's hand: what they have kept, how old they are, and who (if anyone) is signed in. */
async function phone({ ageBand = "adult", kept = [], models = [], who = null, server = offlineAccount, fresh = false, site = BASE } = {}) {
  const ctx = await browser.newContext({ ...PHONE, permissions: ["camera"] });
  // At the live address, answered by the app running here: what a picture says of itself is what people see.
  if (site !== BASE) await ctx.route(`${site}/**`, async (r) => r.fulfill({ response: await r.fetch({ url: r.request().url().replace(site, BASE) }) }));
  await ctx.route(/ytimg\.com|youtube\.com|youtube-nocookie\.com/, (r) => r.abort());
  await server(ctx);
  if (who) await ctx.addCookies([who.cookie]);
  const page = await ctx.newPage();
  if (!fresh) await settle(page, site, { ageBand, shots: kept, models });
  const calm = () => page.addStyleTag({ content: "html{scroll-behavior:auto!important}" });
  return {
    page,
    close: () => ctx.close(),
    async go(path, wait = 900) {
      await page.goto(site + path, { waitUntil: "load" });
      await calm();
      await page.waitForTimeout(wait);
    },
    /** Brings an element to the top of the screen, under the header. */
    async to(locator, under = 84) {
      await locator.first().evaluate((e, y) => (e.scrollIntoView({ block: "start" }), window.scrollBy(0, -y)), under);
      await page.waitForTimeout(150);
    },
    /** Opens a row by its title and brings it to the top. */
    async open(title, under = 84) {
      const row = page.locator("summary, main button[aria-expanded]", { hasText: title }).first();
      await row.click();
      await page.waitForTimeout(400);
      await this.to(row, under);
    },
    async save(id) {
      made.add(id);
      if (only && !only.includes(id)) return;
      // The batter is drawn a moment after the page (longer where a processor does a graphics chip's work).
      const drawing = await page.evaluate(() => [...document.querySelectorAll("canvas")].some((c) => { const r = c.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }));
      await page.waitForTimeout(drawing ? 5000 : 500);
      await page.screenshot({ path: join(OUT, `${id}.jpg`), type: "jpeg", quality: 72 });
    },
  };
}

/** The account's server as this script plays it: `tables` maps the end of an address to what it answers. */
const serverOf = (user, tables) => (ctx) =>
  ctx.route(/supabase\.co/, async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path.endsWith("/auth/v1/user")) return answer(route, user);
    const at = Object.keys(tables).find((t) => path.endsWith(`/${t}`));
    return answer(route, at ? (tables[at](req.method() === "GET" ? null : req.postDataJSON()) ?? []) : [], req.method() === "POST" ? 201 : 200);
  });

const parts = {
  async "first visit"() {
    const p = await phone({ fresh: true });
    await p.go("/", 1800);
    await p.save("landing");
    await p.to(p.page.locator("main h2"), 40);
    await p.save("landing-answer");
    await p.go("/sample");
    await p.save("samples");
    await p.go("/check");
    await p.save("check");
    await p.page.getByRole("button", { name: "Record a shot" }).click();
    await p.save("before");
    await p.close();
  },
  async "check a shot"() {
    const p = await phone({ kept: shots });
    await p.go("/home", 1800);
    await p.save("home");
    await p.go("/check");
    await p.open("How to film");
    await p.save("film");
    await p.go("/check");
    await p.open("Other ways");
    await p.page.getByRole("button", { name: /Line up the camera/ }).click();
    await p.page.waitForTimeout(3500);
    await p.save("lineup");
    await p.close();
  },
  async "reading a shot"() {
    const p = await phone();
    await p.go("/check");
    await p.page.locator("input[type=file]").first().setInputFiles(`${root}tests/assets/drawn-defence.mp4`);
    await p.page.locator('[aria-label="Analysis progress"] .step-done').nth(0).waitFor({ timeout: 90000 });
    await p.save("working");
    await p.close();
  },
  async "the report"() {
    const p = await phone({ kept: shots });
    await p.go(`/report/${newest}`, 1500);
    await p.save("report-1");
    for (const [row, id] of [["Evidence", "report-evidence"], ["Training", "report-training"], ["Comparison", "report-comparison"], ["Progress", "report-progress"], ["Technical details", "report-technical"]]) {
      await p.go(`/report/${newest}`, 1200);
      await p.open(row);
      await p.page.waitForTimeout(900);
      await p.save(id);
    }
    await p.go(`/report/${newest}/print`, 2500);
    await p.save("print-1");
    await p.close();
    const live = await phone({ kept: shots, site: "https://alynn.vercel.app" });
    await live.go(`/report/${newest}`, 1200);
    await live.page.getByRole("button", { name: "Share", exact: true }).click();
    await live.page.locator("dialog[open] img").waitFor({ timeout: 20000 });
    await live.save("share");
    await live.close();
  },
  async "the same shot at each age"() {
    const child = await phone({ ageBand: "u13", kept: shots });
    await child.go(`/report/${newest}`, 1500);
    await child.save("child-answer");
    await child.open("See your shot");
    await child.page.waitForTimeout(900);
    await child.save("child-shot");
    await child.go(`/report/${newest}`, 1200);
    await child.open("Practise this");
    await child.page.waitForTimeout(900);
    await child.save("child-drill");
    await child.close();
    const teen = await phone({ ageBand: "13_15", kept: shots });
    await teen.go(`/report/${newest}`, 1200);
    await teen.open("Evidence");
    await teen.page.waitForTimeout(900);
    await teen.save("teen-shot");
    await teen.close();
  },
  async "other answers"() {
    const p = await phone({ fresh: true });
    for (const key of ["ffd_as_bfd", "drive", "occluded", "photo", "capture_failed"]) {
      await p.go(`/sample/${key}`, 1200);
      await p.save(`sample-${key}`);
    }
    await p.close();
  },
  async "two angles"() {
    const id = (n) => `00000000-0000-4000-8000-0000000000a${n}`;
    const at = "2026-12-20T10:00:00.000Z";
    const [side, front] = await Promise.all([["side_on", 1], ["front_on", 2]].map(([view, n]) => generatedShot({ options: { view }, id: id(n), at, title: n === 1 ? "Side" : "Front", otherAngle: id(n === 1 ? 2 : 1) })));
    const p = await phone({ kept: [side, front] });
    await p.go("/check");
    await p.open("Other ways");
    await p.page.getByRole("button", { name: /Two angles of one ball/ }).click();
    await p.page.evaluate(() => window.scrollTo(0, 0));
    await p.save("dual");
    await p.go(`/angles?a=${id(1)}&b=${id(2)}`, 1500);
    await p.save("angles");
    await p.close();
  },
  async "two phones"() {
    const live = await standIn();
    const ctx = await browser.newContext(PHONE);
    const [A, B] = [await ctx.newPage(), await ctx.newPage()];
    for (const [page, name] of [[A, "first"], [B, "second"]]) await page.goto(`${(await opened(BASE, live, name)).url}/check/pair`, { waitUntil: "load" });
    const save = async (page, name) => {
      made.add(name);
      if (only && !only.includes(name)) return;
      await page.bringToFront();
      await page.waitForTimeout(500);
      await page.screenshot({ path: join(OUT, `${name}.jpg`), type: "jpeg", quality: 72 });
    };
    await save(A, "pair-1");
    await A.getByRole("button", { name: "Get a code" }).click();
    const code = (await A.locator('[aria-label^="Code "]').innerText()).trim();
    await B.getByLabel("Or type the other phone's code").fill(code);
    await B.getByRole("button", { name: "Join" }).click();
    await A.getByText("Does the other phone show this number?").waitFor({ timeout: 10000 });
    await save(A, "pair-2");
    await A.getByRole("button", { name: "Yes, join them" }).click();
    await B.getByText(/Get your camera ready/).waitFor({ timeout: 10000 });
    await A.waitForTimeout(1500);
    await A.getByRole("button", { name: "Start", exact: true }).click();
    await A.getByText("Record now").waitFor({ timeout: 9000 });
    await save(A, "pair-3");
    await ctx.close();
  },
  async "keep improving"() {
    const p = await phone({ kept: shots });
    await p.go("/sessions", 1800);
    await p.save("sessions");
    await p.go("/progress", 1800);
    await p.save("progress");
    await p.go("/profile");
    await p.save("profile");
    await p.close();
    const child = await phone({ ageBand: "u13", kept: shots });
    await child.go("/progress", 1800);
    await child.save("child-progress");
    await child.close();
  },
  async "own model"() {
    const p = await phone({ kept: shots, models: [model] });
    await p.go("/models");
    await p.save("models");
    await p.go(`/models/edit?m=${model.id}`, 1800);
    await p.open("Batter and bat");
    await p.page.getByText("Holding a bat").click();
    await p.to(p.page.locator('section[aria-label="The figure"]'));
    await p.page.waitForTimeout(600);
    await p.save("model-edit");
    await p.open("As text");
    await p.save("model-text");
    await p.go(`/report/${newest}`, 1500);
    await p.open("Your own model");
    await p.page.locator("select").first().selectOption({ index: 1 });
    await p.page.waitForTimeout(800);
    await p.to(p.page.locator("main button[aria-expanded]", { hasText: "Your own model" }));
    await p.save("report-model");
    await p.go("/models/motion", 2500);
    await p.save("motion");
    await p.close();
  },
  async "find your way"() {
    const p = await phone({ fresh: true });
    await p.go("/home");
    await p.page.getByRole("button", { name: "Open menu" }).click();
    await p.save("menu");
    for (const [path, id] of [["/guide", "guide"], ["/science", "science"], ["/privacy", "privacy"], ["/signin", "signin"], ["/library", "library"], ["/coach", "coach-out"]]) {
      await p.go(path, 1800);
      await p.save(id);
    }
    await p.close();
  },
  async coach() {
    const who = signedIn(BASE, "c0000000-0000-0000-0000-000000000000", "coach@example.com");
    const analyses = [
      { id: "x1", owner_id: "a1", title: "Nets", recorded_at: "2026-12-18T10:00:00Z", status: "valid", observed_label: null, capture_confidence: 0.92, requested_shot: "front_foot_defence" },
      { id: "x2", owner_id: "a2", title: "Match day", recorded_at: "2026-12-17T10:00:00Z", status: "uncertain_shot", observed_label: null, capture_confidence: 0.41, requested_shot: "back_foot_defence" },
      { id: "x3", owner_id: "a1", title: "Garden", recorded_at: "2026-12-01T10:00:00Z", status: "valid", observed_label: null, capture_confidence: 0.8, requested_shot: "front_foot_defence" },
    ];
    let views = [{ id: "as1", analysis_id: "x3", coach_id: who.user.id, agrees: "agree", focus: "alignment", notes: "Good.", reviewed_at: "2026-12-02", updated_at: "2026-12-02" }];
    const [squads, members, drills, invites] = [[], [], [], []];
    const p = await phone({
      who,
      server: serverOf(who.user, {
        coach_links: () => [{ player_id: "a1", status: "active" }, { player_id: "a2", status: "active" }],
        coach_invites: (sent) => (sent ? (invites.unshift({ code: "4f9a0c17be23", expires_at: new Date(Date.now() + 14 * 864e5).toISOString() }), invites[0]) : invites),
        profiles: (sent) => (sent ? [] : [{ id: "a1", display_name: "Riya" }, { id: "a2", display_name: "Arjun" }]),
        squads: (sent) => (sent ? (squads.push({ id: "sq1", name: sent.name }), []) : squads),
        squad_members: (sent) => (sent ? (members.push(sent), []) : members),
        analyses: () => analyses,
        coach_assessments: (sent) => (sent ? ((views = views.filter((v) => v.analysis_id !== sent.analysis_id).concat({ id: "n", ...sent, updated_at: new Date().toISOString() })), []) : views),
        assignments: (sent) => (sent ? (drills.push({ id: `g${drills.length}`, coach_id: who.user.id, status: "open", created_at: "2026-12-18", updated_at: "2026-12-18", ...sent }), []) : drills),
      }),
    });
    const { page } = p;
    await p.go("/coach", 1800);
    await p.save("coach-1");
    await page.locator('section[aria-label="To review"] summary').first().click();
    await page.getByText("No", { exact: true }).click();
    await page.getByLabel("Main thing to work on").selectOption("footwork");
    await page.getByLabel("Your words for Arjun").fill("Get your back foot further across.");
    await page.getByLabel(/A drill/).fill("Back and across, 3 sets of 10");
    await p.to(page.locator('section[aria-label="To review"] summary'));
    await p.save("coach-2");
    await page.getByRole("button", { name: "Send to Arjun" }).click();
    await page.waitForTimeout(900);
    await page.locator("summary", { hasText: "Squads" }).click();
    await page.getByLabel("New squad").fill("Under 15s");
    await page.getByRole("button", { name: "Add it" }).click();
    await page.waitForTimeout(800);
    await page.locator("label.pill", { hasText: "Riya" }).click();
    await page.waitForTimeout(800);
    await p.to(page.locator("summary", { hasText: "Squads" }));
    await p.save("coach-3");
    await p.close();
  },
  async "player with a coach"() {
    const who = signedIn(BASE, "a1000000-0000-4000-8000-000000000001", "player@example.com");
    const synced = shots.map((s) => (s.stored.id === newest ? { ...s, stored: { ...s.stored, cloud: { syncedAt: s.stored.createdAt } } } : s));
    const p = await phone({
      who,
      kept: synced,
      server: serverOf(who.user, {
        coach_assessments: () => [{ id: "as1", analysis_id: newest, coach_id: "c0", agrees: "agree", focus: "alignment", notes: "Good step. Now get your nose over your toe.", reviewed_at: "2026-12-04", updated_at: "2026-12-04" }],
        assignments: () => [{ id: "g1", coach_id: "c0", player_id: who.user.id, analysis_id: newest, focus: "alignment", drill: "Freeze and check, 3 sets of 10", retest_by: "2026-12-30", note: null, status: "open", created_at: "2026-12-04", updated_at: "2026-12-04" }],
      }),
    });
    await p.go(`/report/${newest}`, 2000);
    await p.open("From your coach");
    await p.save("feedback");
    await p.go("/profile", 1500);
    await p.open("Your coach", 320);
    await p.save("profile-coach");
    await p.close();
  },
  async admin() {
    const who = signedIn(BASE, "11111111-1111-1111-1111-111111111111", "admin@example.com");
    const p = await phone({ who, kept: shots, server: serverOf(who.user, { is_site_admin: () => true, "rpc/is_site_admin": () => true }) });
    const { page } = p;
    await p.go("/library/manage", 1800);
    await page.getByLabel("Player's name").fill("Test Player");
    await page.getByLabel("The shot").selectOption({ index: 1 });
    await page.getByLabel("Where the recording came from").fill("Filmed for Aline by the player");
    await p.save("manage");
    await p.close();
  },
};

// A few at a time: one of them runs the pose model.
const some = process.env.PARTS?.split(","); // some of the walks, by name
const left = Object.entries(parts).filter(([name]) => !some || some.includes(name));
await Promise.all(
  Array.from({ length: 3 }, async () => {
    while (left.length) {
      const [name, take] = left.shift();
      try {
        await take();
        console.log("ok    ", name);
      } catch (e) {
        console.log("FAILED", name, String(e.message).split("\n").slice(0, 3).join(" "));
        process.exitCode = 1;
      }
    }
  }),
);
await browser.close();
const wanted = new Set(SCREENS.map((s) => s.id));
const kept = readdirSync(OUT).map((f) => f.replace(/\.jpg$/, ""));
const missing = [...wanted].filter((id) => !made.has(id));
const unused = kept.filter((id) => !wanted.has(id));
if (some) process.exit(process.exitCode ?? 0);
if (missing.length) console.log("Not captured here, but on the map:", missing.join(", "));
if (unused.length) console.log("A picture of a screen no longer on the map (delete it):", unused.join(", "));
if (missing.length) process.exitCode = 1;
// The stand-in for the live connection would keep this open.
process.exit(process.exitCode ?? 0);
