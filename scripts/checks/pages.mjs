// The page checks every change to a screen must pass (see .claude/skills/quality-bar):
//   npm run build && npm run check:pages
// Opens every page in Chromium at phone width, in the dark and the daylight theme, with every
// closed section opened (a report's for each age it can be shown for, and the menu), and fails
// (exit 1) on any of:
//   - an accessibility violation (axe-core)
//   - sideways page scroll, words cut short, cut through, off the side or over other words (crowded.mjs)
//   - a control under 44 px (links inside running text are exempt, as WCAG 2.5.8 allows)
//   - a box to type in or choose from with letters under 16 px (an iPhone zooms the page for one)
//   - a word drawn in a picture that runs off its left or right edge
//   - a page error or console error
//   - more or fewer than one h1
//   - an internal link that doesn't answer
//   - a paragraph of 30 words or more showing when the page opens (keep it short; <Hold> the rest)
//   - the same words, on a phone and a small one with the browser's letters set twice as large, and on
//     a page zoomed to twice its size: every section again, for every age
//   - a section, or an age, that a finger can't press because something lies over it
//   - on the landing and Home, the main button below the first screen, upright or on its side
// The pages that show what a person has kept are opened twice: empty, and with ten shots and a
// model on the device (made by the engine's own generator, as each age sees them).
// The database is never called: pages that draw from it get one sample answer, the same on
// every machine (VISITS in pages-list.mjs).
// With TIMING=1 it also prints load numbers at 4× CPU slowdown (largest paint, blocking time,
// layout shift, bytes); those are reported, not gated, because they vary between machines.
// Safari's and Firefox's engines, more sizes and the flows: browsers.mjs.
//
// It starts `next start` itself on PORT (3111) unless BASE points at a running server.
// PAGES=/a,/b limits the pages. A page added to src/app must be added to pages-list.mjs
// (tests/standards.test.ts fails otherwise).

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { availableParallelism } from "node:os";
import { aModel, settle, tenShots } from "../../tests/e2e/helpers.mjs";
import { crowded } from "./crowded.mjs";
import { KEPT_PAGES, MORE_SAMPLES, PAGES, VISITS } from "./pages-list.mjs";

const require = createRequire(import.meta.url);
const { chromium } = await import("playwright").catch(() => import(process.env.PLAYWRIGHT_PATH ?? "/opt/node22/lib/node_modules/playwright/index.mjs"));
const axe = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

const only = process.env.PAGES?.split(",");
const pages = only ?? [...PAGES, ...MORE_SAMPLES];
const kept = only ? KEPT_PAGES.filter((p) => only.includes(p)) : KEPT_PAGES;
const port = process.env.PORT ?? "3111";
const base = process.env.BASE ?? `http://localhost:${port}`;
const timing = !!process.env.TIMING;
const AGES = ["Under 13", "13 to 18", "Adults"];
// For whoever needs it larger: their letters set twice as large (the browser's own setting), and the
// page zoomed to twice its size (an iPhone's "aA", Chrome's zoom), which is a screen half as wide.
const LARGER = [
  { as: "large letters at 390", width: 390, height: 844, letters: true },
  { as: "large letters at 320", width: 320, height: 568, letters: true },
  { as: "zoomed to twice its size", width: 195, height: 422 },
];
// Pages side by side, one at a time when their speed is being measured.
const AT_ONCE = timing ? 1 : Math.max(1, Math.min(4, availableParallelism()));

let server = null;
if (!process.env.BASE) {
  server = spawn("npx", ["next", "start", "-p", port], { stdio: "ignore", detached: true });
  for (let i = 0; i < 60; i++) {
    if (await fetch(base).then((r) => r.ok).catch(() => false)) break;
    await new Promise((r) => setTimeout(r, 500));
  }
}
const stop = () => {
  if (server) try { process.kill(-server.pid); } catch {}
};

// The check never calls the live database: it would see different things on different machines
// (a sandbox can't reach it, CI can) and would write test visits into the visitor log.
const database = (route) => {
  const url = route.request().url();
  const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  if (url.includes("/rpc/visits_overview")) return json(VISITS);
  if (url.includes("/auth/")) return json({ message: "not signed in" }, 401);
  return json([]);
};

// What a person has kept: ten shots over ten weeks, one of them another shot, and a model of their own.
const shots = kept.length ? await tenShots() : [];
// The one that is opened reads as a real clip's result does, and is named as a phone names a file: one
// long word, with no space in it to break at.
const FILE_NAME = "VID_20261226_103412_slow_motion_nets_front_foot_defence_export_1080p";
if (shots[9]) {
  delete shots[9].stored.payload.demo;
  Object.assign(shots[9].stored, { title: FILE_NAME, notes: FILE_NAME });
}
const model = { ...aModel(), name: FILE_NAME };
const address = (path) => path.replace(":shot", shots[9]?.stored.id ?? "").replace(":model", model.id);
const keep = (page, ageBand) => settle(page, base, { ageBand, shots, models: [model] });

const problems = [];
const links = new Set();
const rows = [];
// A browser each for the pages open side by side: pages in one browser queue for one graphics process,
// and without a graphics chip four batters at once kept a page waiting longer than anyone's device would.
const lanes = Array.from({ length: AT_ONCE }, () => ({}));
const launched = [];
const start = async (args = []) => {
  const b = await chromium.launch({ args });
  launched.push(b);
  return b;
};
const usual = async (lane) => (lane.usual ??= await start());
const large = async (lane) => (lane.large ??= await start(["--blink-settings=defaultFontSize=32,defaultFixedFontSize=26"]));

/** Does the jobs a few at a time. */
const each = async (jobs, act) => {
  const left = [...jobs];
  await Promise.all(lanes.map(async (lane) => { while (left.length) await act(left.shift(), lane); }));
};

/** What is wrong with the page as it stands. Runs in the page. */
const read = () => {
  const showing = (e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden";
  };
  const said = (e) => (e.textContent || e.getAttribute("aria-label") || e.tagName).trim().slice(0, 28);
  const small = [...document.querySelectorAll("a,button,input:not([type=hidden]),select,textarea,[role=button],[role=tab],[role=radio],summary")].filter((e) => {
    if (!showing(e) || e.closest("svg") || ["checkbox", "radio", "file"].includes(e.type)) return false;
    const text = e.closest("p,li,dd,td,label");
    if (e.tagName === "A" && getComputedStyle(e).display === "inline" && text && (text.textContent || "").trim().length > (e.textContent || "").trim().length + 15) return false;
    return e.getBoundingClientRect().height < 44;
  });
  const zooms = [...document.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]),select,textarea")].filter((e) => showing(e) && parseFloat(getComputedStyle(e).fontSize) < 16);
  const cut = [...document.querySelectorAll("svg text")].filter((t) => {
    const r = t.getBoundingClientRect(), box = t.ownerSVGElement.getBoundingClientRect();
    return showing(t) && getComputedStyle(t.ownerSVGElement).overflow !== "visible" && (r.left < box.left - 1 || r.right > box.right + 1);
  });
  return {
    h1: document.querySelectorAll("h1").length,
    small: small.map((e) => `control under 44 px: ${said(e)} (${Math.round(e.getBoundingClientRect().height)} px)`),
    cut: cut.map((e) => `a drawn word runs off its picture: ${said(e)}`),
    zooms: zooms.map((e) => `letters under 16 px in a box: ${e.getAttribute("aria-label") || e.name || said(e)}`),
    links: [...document.querySelectorAll('a[href^="/"]')].map((a) => a.getAttribute("href").split("#")[0].split("?")[0]),
  };
};

/** Waits until nothing on the page is still changing colour or size: on a busy machine a change made for 150 ms takes longer. */
const atRest = (page) =>
  page.evaluate(async () => {
    const until = performance.now() + 8000;
    do await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    while (performance.now() < until && document.getAnimations().some((a) => a.playState === "running" && a.effect?.getComputedTiming().iterations !== Infinity));
  });

/** Opens every closed row. Some draw what they hold, more closed rows among it, only once opened. */
const open = async (page) => {
  for (let i = 0; i < 5; i++) {
    const opened = await page.evaluate(() => {
      const shut = [...document.querySelectorAll("details:not([open])")];
      shut.forEach((d) => (d.open = true));
      return shut.length;
    });
    if (!opened) break;
    await page.waitForTimeout(150);
  }
  // Measured at rest: a row still opening is not yet its size.
  await page.waitForTimeout(250);
  await atRest(page);
};

/** Goes through all a page has: its closed rows, the menu (from Home), and a report's sections one by one, a sample's for each age. */
const walk = async (page, at, look, say) => {
  // Pressed as a finger would. What lies over it is said, and the walk goes on.
  const press = (it, name) => it.click({ timeout: 10000 }).catch(() => (say(`"${name}" can't be pressed`), it.evaluate((e) => e.click())));
  await open(page);
  await look("");
  if (at === "/home") {
    await press(page.getByRole("button", { name: "Open menu" }), "Open menu");
    await page.waitForTimeout(300);
    await look(" → menu");
  }
  // A report's sections are buttons, each opened in turn. A sample can be shown for any age.
  const sections = async (as) => {
    const rows = page.locator("main button[aria-expanded]");
    const n = await rows.count();
    if (!n && at !== "/sample/capture_failed") say(`no sections${as}`);
    for (let i = 0; i < n; i++) {
      const name = (await rows.nth(i).innerText()).split("\n")[0].trim();
      if ((await rows.nth(i).getAttribute("aria-expanded")) !== "true") await press(rows.nth(i), name);
      await page.waitForTimeout(200);
      await open(page);
      await look(`${as} → ${name}`);
    }
  };
  if (at === "/report/:shot") await sections("");
  if (/^\/sample\/[^/]+$/.test(at))
    for (const age of AGES) {
      const pill = page.locator("main label").filter({ hasText: age }).first();
      if (!(await pill.count())) {
        say(`can't be shown for "${age}"`);
        continue;
      }
      await press(pill, age);
      await page.waitForTimeout(150);
      await sections(` → ${age}`);
    }
};

try {
  // As each age sees them: the pages with what a person has kept differ by it, the rest are asked below.
  const jobs = ["dark", "light"].flatMap((theme, i) => [
    // The extra samples in one theme each: what they draw is the same parts, in the same colours.
    ...pages.filter((path) => only || !MORE_SAMPLES.includes(path) || MORE_SAMPLES.indexOf(path) % 2 === i).map((path) => ({ theme, path })),
    ...kept.flatMap((path) => (path === "/progress" || path === "/report/:shot" ? ["u13", "13_15", "adult"] : [["u13", "adult"][i]]).map((ageBand) => ({ theme, path, ageBand }))),
  ]);
  await each(jobs, async ({ theme, path: at, ageBand }, lane) => {
    const path = ageBand ? `${at} (with shots, ${ageBand})` : at;
    const ctx = await (await usual(lane)).newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await ctx.route(/supabase\.co/, database);
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(`page error: ${e.message.slice(0, 140)}`));
    page.on("console", (m) => m.type() === "error" && !/Failed to load resource|ERR_CERT/.test(m.text()) && errors.push(`console: ${m.text().slice(0, 140)}`));
    if (ageBand) await keep(page, ageBand);
    let load = null;
    if (timing && theme === "dark" && !ageBand) {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      await cdp.send("Network.enable");
      load = { bytes: 0 };
      cdp.on("Network.loadingFinished", (e) => (load.bytes += e.encodedDataLength));
      await page.addInitScript(() => {
        window.__lcp = 0; window.__cls = 0; window.__tbt = 0;
        new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
        new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
        new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__tbt += Math.max(0, e.duration - 50); }).observe({ type: "longtask", buffered: true });
      });
    }
    const response = await page.goto(base + address(at), { waitUntil: "networkidle", timeout: 60000 }).catch(() => null);
    await page.waitForTimeout(timing ? 1200 : 600);
    if (!response || response.status() >= 400) problems.push(`${path}: answered ${response?.status() ?? "nothing"}`);
    if (theme === "light") await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    await atRest(page);
    if (load) {
      const m = await page.evaluate(() => ({ lcp: Math.round(window.__lcp), tbt: Math.round(window.__tbt), cls: +window.__cls.toFixed(3) }));
      rows.push(`${path} | ${m.lcp} ms | ${m.tbt} ms | ${m.cls} | ${Math.round(load.bytes / 1024)} KB`);
    }
    const say = (what, where = "") => problems.push(`${theme} ${path}${where}: ${what}`);
    const check = async (where) => {
      const m = await page.evaluate(read);
      m.links.forEach((l) => links.add(l));
      if (m.h1 !== 1) say(`${m.h1} h1 headings (one expected)`, where);
      for (const s of new Set([...m.small, ...m.zooms, ...m.cut, ...(await page.evaluate(crowded, FILE_NAME))])) say(s, where);
      if (!(await page.evaluate(() => "axe" in window))) await page.addScriptTag({ content: axe });
      const found = await page.evaluate(async () => (await window.axe.run(document, { resultTypes: ["violations"] })).violations.map((v) => `${v.id} (${v.impact}, ${v.nodes.length}): ${v.nodes[0].target.join(" ")}`));
      found.forEach((f) => say(f, where));
    };
    // Short on the page (the owner, 2026-11-17): no paragraph of 30 words or more shows on
    // arrival. The full text belongs behind a long press (components/common/hold.tsx).
    const long = await page.evaluate(() =>
      [...document.querySelectorAll("main p, main li, main dd, main figcaption, main td")]
        .filter((e) => e.offsetParent !== null && !e.closest("details:not([open]), dialog, .hold") && !e.querySelector("p, li, dd, td"))
        .map((e) => (e.innerText || "").trim())
        .filter((t) => t.split(/\s+/).length >= 30)
        .map((t) => `${t.split(/\s+/).length} words: "${t.slice(0, 60)}…"`),
    );
    // A print layout is paper: nothing to press there, so the full text stays.
    if (!at.endsWith("/print")) for (const l of long) say(`a long paragraph on arrival (${l}); put the full text behind a <Hold>`);
    await walk(page, at, check, say);
    for (const e of new Set(errors)) say(e);
    await ctx.close();
  });
  // The one thing to do, "Check your shot", is on the first screen: upright, on its side, small or large.
  const first = ["/", "/home"].filter((p) => pages.includes(p)).flatMap((at) => [[195, 422], [320, 568], [390, 844], [568, 320], [844, 390], [820, 1180], [1280, 800]].map(([width, height]) => ({ at, width, height })));
  await each(first, async ({ at, width, height }, lane) => {
    const ctx = await (await usual(lane)).newContext({ viewport: { width, height } });
    await ctx.route(/supabase\.co/, database);
    const page = await ctx.newPage();
    await page.goto(base + at, { waitUntil: "load", timeout: 60000 }).catch(() => null);
    const end = await page.locator("main .btn-primary").first().evaluate((e) => e.getBoundingClientRect().bottom).catch(() => Infinity);
    if (end > height) problems.push(`${at} at ${width} by ${height}: the main button is below the first screen`);
    await ctx.close();
  });
  const ctx = await (await usual(lanes[0])).newContext();
  await each([...links].filter((l) => l && !l.startsWith("/api") && !l.startsWith("/auth")), async (l) => {
    const r = await ctx.request.get(base + l, { maxRedirects: 5 }).catch(() => null);
    if (!r || r.status() >= 400) problems.push(`link ${l}: answered ${r?.status() ?? "nothing"}`);
  });
  // The same pages, larger, for each age that sees them differently.
  const seen = [...pages.map((at) => ({ at })), ...kept.flatMap((at) => ["u13", "13_15", "adult"].map((ageBand) => ({ at, ageBand })))].filter((j) => !j.at.endsWith("/print"));
  await each(LARGER.flatMap((size) => seen.map((j) => ({ ...j, size }))), async ({ at, ageBand, size }, lane) => {
    const ctx = await (await (size.letters ? large : usual)(lane)).newContext({ viewport: { width: size.width, height: size.height }, isMobile: true, hasTouch: true });
    await ctx.route(/supabase\.co/, database);
    const page = await ctx.newPage();
    const say = (what, where = "") => problems.push(`${size.as}, ${ageBand ? `${at} (with shots, ${ageBand})` : at}${where}: ${what}`);
    const look = async (where) => (await page.evaluate(crowded, FILE_NAME)).forEach((f) => say(f, where));
    if (ageBand) await keep(page, ageBand);
    await page.goto(base + address(at), { waitUntil: "load", timeout: 60000 }).catch(() => null);
    await page.waitForTimeout(700);
    await look(" on arrival");
    await walk(page, at, look, say);
    await ctx.close();
  });
} finally {
  await Promise.all(launched.map((b) => b.close()));
  stop();
}

if (rows.length) console.log(["page | largest paint | blocking | layout shift | bytes", ...rows].join("\n"));
console.log(`${pages.length} pages, ${kept.length} of them again with shots on the device, 2 themes, ${AGES.length} ages, ${LARGER.length} larger sizes, ${links.size} internal links.`);
if (problems.length) {
  console.error(`${problems.length} problem${problems.length === 1 ? "" : "s"}:\n- ${[...new Set(problems)].join("\n- ")}`);
  process.exit(1);
}
console.log("No problems.");
