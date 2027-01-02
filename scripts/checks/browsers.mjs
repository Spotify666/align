// Every page at six screen sizes, and the main flows from the first tap to the last, in the three
// engines people's browsers are made of: Chrome's (Android, Windows, Mac), Safari's (WebKit: every
// iPhone and iPad, and Macs) and Firefox's (Gecko).
//   npm run build && npm run check:browsers     ENGINES=chrome,webkit,firefox  FLOWS="report|clip"  PAGES=/a,/b  BASE=http://…
// Fails (exit 1) on a page error, sideways page scroll, a control off the side of the screen, words
// cut short or lying over other words (crowded.mjs), not exactly one h1, or a flow that doesn't end
// where it should. An engine
// that isn't installed is said, not passed (and fails when ENGINES asked for it by name): see
// webdriver.mjs for what each needs. These are the engines, not the devices: a real iPhone's camera,
// share sheet and memory are not in this check.
//
// The app is opened through a small server of this script's own, in a frame of each size (a desktop
// browser's window won't go as narrow as a phone). It adds two things to every page: a note of
// anything that goes wrong from the first line on, and an empty, signed-out account, so the live
// database is never called.

import { spawn } from "node:child_process";
import { createServer, request } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { generatedShot } from "../../tests/e2e/helpers.mjs";
import { crowded } from "./crowded.mjs";
import { PAGES, VISITS } from "./pages-list.mjs";
import { launch } from "./webdriver.mjs";

const pages = process.env.PAGES ? process.env.PAGES.split(",") : PAGES;
const engines = (process.env.ENGINES ?? "chrome,webkit,firefox").split(",");
const out = process.env.SHOTS ?? null; // a folder for pictures of each step, to look at
const CLIP = process.env.CLIP ?? fileURLToPath(new URL("../../tests/assets/drawn-defence.mp4", import.meta.url));
/** A phone's page zoomed to twice its size (a screen half as wide), phones small and large, a phone held sideways, a tablet, a laptop. */
const ZOOMED = [195, 422];
const SIZES = [ZOOMED, [320, 568], [390, 844], [844, 390], [820, 1180], [1440, 900]];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const only = process.env.FLOWS ? new RegExp(process.env.FLOWS) : null; // some of the flows, by name
if (out) mkdirSync(out, { recursive: true });

let base = process.env.BASE;
let server = null;
if (!base) {
  base = "http://localhost:3112";
  server = spawn("npx", ["next", "start", "-p", "3112"], { stdio: "ignore", detached: true });
  for (let i = 0; i < 60 && !(await fetch(base).then((r) => r.ok).catch(() => false)); i++) await wait(500);
}

const FIRST = `<script>(function(){
  var bad = window.__bad = [];
  addEventListener("error", function(e){ if (e.message) bad.push("page error: " + e.message + " " + (e.filename || "").split("/").pop() + ":" + e.lineno); });
  addEventListener("unhandledrejection", function(e){ bad.push("unhandled: " + ((e.reason && (e.reason.message || e.reason)) || "?")); });
  var was = console.error; console.error = function(){ var t = Array.prototype.map.call(arguments, String).join(" "); if (!/XNNPACK|WebGL|GL_|gl_context|Feedback manager|OpenGL/.test(t)) bad.push("console: " + t.slice(0, 160)); return was.apply(console, arguments); };
  if (top.name === "keeps nothing") ["indexedDB", "localStorage", "sessionStorage"].forEach(function(k){ Object.defineProperty(window, k, { configurable: true, get: function(){ throw new DOMException("refused", "SecurityError"); } }); });
  var real = window.fetch; window.fetch = function(u, o){ var url = String((u && u.url) || u); if (url.indexOf("supabase.co") < 0) return real.apply(this, arguments);
    var auth = url.indexOf("/auth/") > 0; return Promise.resolve(new Response(auth ? "{}" : url.indexOf("visits_overview") > 0 ? ${JSON.stringify(JSON.stringify(VISITS))} : "[]", { status: auth ? 401 : 200, headers: { "content-type": "application/json" } })); };
})()</script>`;
const proxy = createServer((req, res) => {
  if (req.url === "/__blank") return res.writeHead(200, { "content-type": "text/html" }).end('<!doctype html><title>frame</title><style>body{margin:0;background:#555}iframe{border:0;display:block;background:#fff}</style><iframe id="f" width="390" height="844" allow="fullscreen"></iframe>');
  const to = new URL(req.url, base);
  const up = request(to, { method: req.method, headers: { ...req.headers, host: to.host, "accept-encoding": "identity" } }, (r) => {
    const headers = { ...r.headers };
    delete headers["x-frame-options"];
    if (!/text\/html/.test(headers["content-type"] ?? "")) return res.writeHead(r.statusCode, headers), r.pipe(res);
    const parts = [];
    r.on("data", (d) => parts.push(d)).on("end", () => {
      const html = Buffer.concat(parts).toString("utf8").replace(/<head[^>]*>/, (h) => h + FIRST);
      delete headers["content-length"];
      res.writeHead(r.statusCode, headers).end(html);
    });
  });
  up.on("error", () => res.writeHead(502).end());
  req.pipe(up);
});
await new Promise((r) => proxy.listen(0, r));
const at = `http://localhost:${proxy.address().port}`;

const problems = [];

async function check(engine) {
  const b = await launch(engine).catch((e) => ({ failed: e.message }));
  if (!b || b.failed) {
    const why = `${engine}: not run (${b?.failed ?? "not installed on this machine"})`;
    // Asked for by name, not being there is a problem; otherwise it is only said.
    if (process.env.ENGINES) problems.push(why);
    return console.log(why);
  }
  const say = (what) => problems.push(`${b.name}: ${what}`);
  const ok = (yes, what) => {
    if (!yes) say(what);
    return yes;
  };
  let n = 0;
  const picture = async (name) => {
    if (out) writeFileSync(`${out}/${engine}-${String(++n).padStart(2, "0")}-${name}.png`, await b.shot());
  };

  await b.timeouts(120000);
  await b.size(1500, 1290);
  await b.go(`${at}/__blank`);

  const resize = async (w, h) => {
    await b.frame(null);
    await b.run((w, h) => ((document.getElementById("f").width = w), (document.getElementById("f").height = h), true), w, h);
    await b.frame("#f");
  };
  /** Opens a page in the frame and waits until it has settled. */
  const open = async (path) => {
    await b.frame(null);
    await b.run((u) => ((document.getElementById("f").src = u), true), path);
    await b.frame("#f");
    for (let i = 0; i < 80; i++) {
      await wait(100);
      if (await b.run((p) => document.readyState === "complete" && location.pathname + location.search === p && !!document.querySelector("h1") && !!window.next?.router, path.split("#")[0]).catch(() => false)) break;
      if (i % 20 === 19) {
        await b.frame(null);
        await b.frame("#f");
      }
    }
    await wait(250);
  };
  const errors = async (where) => {
    for (const e of new Set(await b.run(() => (window.__bad || []).splice(0)))) say(`${where}: ${e}`);
  };
  const text = () => b.run(() => document.querySelector("main")?.innerText ?? document.body.innerText);
  /** Marks the control with these words (its own text or label) and clicks it for real. */
  const tap = async (words, css = "button,a,summary,label,[role=radio]") => {
    for (let i = 0; i < 40; i++) {
      const found = await b.run(
        (words, css) => {
          document.querySelectorAll("[data-tap]").forEach((e) => e.removeAttribute("data-tap"));
          const said = (e) => (e.getAttribute("aria-label") || e.innerText || "").replace(/\s+/g, " ").trim();
          const seen = [...document.querySelectorAll(css)].filter((e) => e.getClientRects().length && !e.disabled);
          const e = seen.find((x) => said(x) === words) ?? seen.find((x) => said(x).startsWith(words));
          if (!e) return false;
          e.setAttribute("data-tap", "");
          e.scrollIntoView({ block: "center", behavior: "instant" });
          return true;
        },
        words,
        css,
      );
      if (found) {
        await wait(60);
        await b.click(await b.find("[data-tap]"));
        await wait(200);
        return true;
      }
      await wait(100);
    }
    say(`nothing to tap called "${words}"`);
    return false;
  };
  /** Everything on the screen has the room it needs. */
  const fits = async (where) => {
    for (const f of await b.run(crowded, "")) say(`${where}: ${f}`);
  };
  const until = async (test, what, ms = 8000, ...args) => {
    for (let t = 0; t < ms; t += 150) {
      if (await b.run(test, ...args).catch(() => false)) return true;
      await wait(150);
    }
    return ok(false, what);
  };
  const flow = async (name, steps) => {
    if (only && !only.test(name)) return;
    const before = problems.length;
    try {
      await b.front();
      await steps();
      await errors(name);
    } catch (e) {
      say(`${name}: ${e.message}`);
      await errors(name).catch(() => {});
    }
    if (problems.length > before) await picture(`${name.replace(/\W+/g, "-")}-failed`).catch(() => {});
    console.log(`  ${problems.length > before ? "FAIL" : "ok  "} ${name}`);
  };

  console.log(b.name);
  const t0 = Date.now();
  await flow(`${pages.length} pages at ${SIZES.length} sizes`, async () => {
    for (const path of pages) {
      await resize(390, 844);
      await open(path);
      for (const [w, h] of SIZES) {
        await resize(w, h);
        await wait(60);
        await fits(`${path} at ${w}×${h}`);
        const n = await b.run(() => document.querySelectorAll("h1").length);
        if (n !== 1) say(`${path} at ${w}×${h}: ${n} h1 headings`);
      }
      await errors(path);
    }
  });
  await resize(390, 844);

  await flow("the landing's batter: there with the page, plays to contact, stops on a moment", async () => {
    await open("/");
    ok(await b.run(() => /stance-/.test(getComputedStyle(document.querySelector(".batter-stance")).backgroundImage)), "he isn't there with the page");
    const line = () => document.querySelector(".batter-line").getAttribute("opacity");
    await until(() => document.querySelector(".batter-line").getAttribute("opacity") === "1", "the shot doesn't play to contact", 15000);
    const kit = () => {
      const c = document.querySelector(".batter-figure canvas");
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 40) if (Math.abs(d[i] - d[0]) > 90) n++;
      return n;
    };
    ok((await b.run(kit)) > 500, "nothing is drawn of him");
    await picture("landing-contact");
    await tap("Backlift");
    await until(() => document.querySelector(".batter-line").getAttribute("opacity") !== "1", "pressing a moment doesn't stop there");
    ok((await b.run(line)) === "0.55", "the line isn't drawn at a held moment");
  });

  await flow("a left-hander's batter: asked for, kept after a reload, the profile untouched", async () => {
    const shown = () => b.run(() => /stance-left-/.test(getComputedStyle(document.querySelector(".batter-stance")).backgroundImage));
    await open("/");
    ok(!(await shown()), "a left-hander before anyone asked");
    await tap("Left", "label");
    await until(() => document.documentElement.dataset.hand === "left", "asking for a left-hander does nothing");
    await open("/");
    ok(await shown(), "the right-hander is back after a reload");
    ok(await b.run(() => !/"handedness":"left"/.test(localStorage.getItem("align.profile.v1") ?? "")), "the profile's hand was changed");
    await tap("Right", "label");
    await until(() => document.documentElement.dataset.hand !== "left", "he can't be turned back to a right-hander");
  });

  await flow("menu", async () => {
    await open("/home");
    await tap("Open menu");
    await until(() => !!document.querySelector("dialog[open]"), "the menu doesn't open");
    await picture("menu");
    await b.key("Escape");
    await until(() => !document.querySelector("dialog[open]"), "Escape doesn't close the menu");
  });

  await flow("a page opened from the bottom of another starts at its top", async () => {
    await open("/guide");
    await b.run(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await tap("Privacy", "footer a");
    await until(() => location.pathname === "/privacy" && scrollY < 2, "opens part-way down");
  });

  await flow("report for every age", async () => {
    await open("/sample/valid_ffd");
    for (const [age, row] of [["Under 13", "See your shot"], ["13 to 18", "Evidence"], ["Adults", "Evidence"]]) {
      await tap(age, "label");
      if (!(await b.run((r) => [...document.querySelectorAll("button[aria-expanded=true]")].some((e) => e.innerText.startsWith(r)), row))) await tap(row, "button[aria-expanded]");
      await until(
        () => {
          const c = document.querySelector(".stage canvas, canvas.stage, .stage-fit canvas");
          if (!c?.width) return false;
          const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
          let kit = 0;
          for (let i = 0; i < d.length; i += 40) if (d[i] > 150 && d[i + 1] > 140 && d[i + 2] > 120) kit++;
          return kit > 60;
        },
        `${age}: the batter isn't drawn`,
        12000,
      );
      const marked = await b.run(() => {
        const c = document.querySelector(".stage canvas, canvas.stage, .stage-fit canvas");
        const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
        let orange = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] > 220 && d[i + 1] > 70 && d[i + 1] < 140 && d[i + 2] < 40) orange++;
        return orange / (c.width * c.height);
      });
      ok(marked > 0.0005, `${age}: nothing marked on the picture`);
      await picture(`report-${age.replace(/\W+/g, "-")}`);
    }
    const was = await b.run(() => document.querySelector("input[type=range]")?.value);
    await tap("Play");
    await until((w) => document.querySelector("input[type=range]")?.value !== w, "Play doesn't move the shot", 8000, was);
  });

  await flow("your shots: open, name, find, delete", async () => {
    const id = (i) => `00000000-0000-4000-8000-00000000000${i}`;
    // Nine days' clips, all checked today.
    const rows = await Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => generatedShot({ options: { seed: 40 + i }, id: id(i), recordedAt: new Date(Date.now() - i * 86400000).toISOString() })));
    await open("/privacy");
    const put = await b.later(
      function (list, done) {
        const r = indexedDB.open("align", 1);
        r.onupgradeneeded = () => {
          r.result.createObjectStore("analyses", { keyPath: "id" }).createIndex("recordedAt", "recordedAt");
          r.result.createObjectStore("tracks");
          r.result.createObjectStore("keyframes");
        };
        r.onerror = () => done(String(r.error));
        r.onsuccess = () => {
          const t = r.result.transaction(["analyses", "tracks"], "readwrite");
          for (const x of list) {
            t.objectStore("analyses").put(x.stored);
            t.objectStore("tracks").put(Uint8Array.from(atob(x.tracks), (c) => c.charCodeAt(0)), x.stored.id);
          }
          t.oncomplete = () => (r.result.close(), done("ok"));
          t.onerror = () => done(String(t.error));
        };
      },
      rows,
    );
    ok(put === "ok", `the device's storage: ${put}`);
    const listed = (n) => document.querySelectorAll('a[href^="/report/"]').length === n;
    await open("/sessions");
    await until(listed, "nine saved shots aren't listed", 8000, 9);
    await picture("shots");
    await b.run((h) => document.querySelector(`a[href="${h}"]`).click(), `/report/${id(2)}`);
    await until(() => /front-foot defence/i.test(document.querySelector("#verdict")?.innerText ?? ""), "a saved report doesn't open");
    await picture("saved-report");
    // Everything the picture has written on it, as it is written.
    await b.run(() => {
      window.__written = [];
      const real = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text, ...where) {
        window.__written.push(text);
        return real.call(this, text, ...where);
      };
      return true;
    });
    await tap("Share", "button");
    await until(() => {
      const i = document.querySelector("dialog[open] img");
      return !!i && i.complete && i.naturalWidth === 1080 && i.naturalHeight === 1350;
    }, "the result isn't made into a picture", 15000);
    // Its own pixels: the batter's kit, and the orange of the one thing to fix.
    const drawn = await b.run(() => {
      const c = document.createElement("canvas");
      c.width = 270;
      c.height = 338;
      const g = c.getContext("2d");
      g.drawImage(document.querySelector("dialog[open] img"), 0, 0, 270, 338);
      const d = g.getImageData(0, 0, 270, 338).data;
      let kit = 0, orange = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i] > 150 && d[i + 1] > 140 && d[i + 2] > 120) kit++;
        if (d[i] > 200 && d[i + 1] > 60 && d[i + 1] < 150 && d[i + 2] < 60) orange++;
      }
      return { kit, orange };
    });
    ok(drawn.kit > 1500 && drawn.orange > 60, `the picture to share is empty (${drawn.kit} light, ${drawn.orange} orange)`);
    await wait(400);
    await picture("share");
    ok(await b.run(() => [...document.querySelectorAll("dialog[open] button")].filter((e) => /^(Send it|Save the picture|Copy the words)$/.test(e.innerText.trim())).length >= 2), "the picture can't be sent or saved");
    // One shot has one day everywhere, the day it was filmed, whenever it was checked.
    const filmed = rows[1].stored.recordedAt;
    ok(await b.run((iso) => window.__written.includes(new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })), filmed), "the picture to share doesn't say the day it was filmed");
    await tap("Close", "dialog[open] button");
    await until(() => !document.querySelector("dialog[open]"), "the sharing sheet doesn't close");
    await open(`/report/${id(2)}/print`);
    await until((iso) => document.querySelector("main header")?.innerText.includes(new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })), "the printed report doesn't say the day it was filmed", 8000, filmed);
    await open(`/report/${id(2)}`);
    await until(() => !!document.querySelector("#verdict"), "the report doesn't open again");
    await tap("Name and notes", "summary");
    await b.type(await b.find("input[maxlength='120']"), "Nets with Sam");
    await tap("Tags", "label");
    await until(() => [...document.querySelectorAll("[role=status]")].some((e) => e.innerText === "Saved."), "a new name isn't saved");
    await open("/sessions");
    await until(listed, "the shots aren't listed again", 8000, 9);
    await b.type(await b.find("input[type=search]"), "sam");
    await until(() => document.querySelectorAll('a[href^="/report/"]').length === 1 && /Nets with Sam/.test(document.querySelector("main").innerText), "searching doesn't find the shot by its new name");
    await tap("Nets with Sam", "a");
    await until(() => !!document.querySelector("#verdict"), "the found shot doesn't open");
    // Was Aline right? Said to have been another shot, it stays said, and counts on Your shots.
    await tap("No", "fieldset label");
    await tap("Cut", "fieldset label");
    await until(() => document.querySelector("main").innerText.includes("You said it was a cut."), "the batter's own answer isn't taken");
    await open("/sessions");
    await until(listed, "the shots aren't listed after an answer", 8000, 9);
    ok((await text()).includes("You said it was a cut."), "the list still gives advice for a shot they say they didn't play");
    await tap("How often is Aline right?", "summary");
    await tap("Make the file", "button");
    await until(() => [...document.querySelectorAll("button")].some((e) => e.innerText.trim() === "Save the file"), "the file of test shots isn't made");
    await fits("how often Aline is right");
    await tap("Nets with Sam", "a");
    await until(() => document.querySelector("main").innerText.includes("You said it was a cut."), "the answer is gone when the shot is opened again");
    await tap("Delete", "button");
    await tap("Delete", '[role="group"] button');
    await until((n) => location.pathname === "/sessions" && document.querySelectorAll('a[href^="/report/"]').length === n, "a deleted shot is still listed", 8000, 8);
    await open("/progress");
    await until(() => document.querySelectorAll("figure").length > 0, "no charts from saved shots");
    await picture("progress");
  });

  await flow("a shot model: make, move a joint, keep", async () => {
    await open("/models");
    await tap("New model");
    await wait(400);
    if (await b.run(() => location.pathname === "/models")) await tap("Start placing joints");
    const knee = 'svg g[aria-label="Front knee"]';
    await until((k) => location.pathname === "/models/edit" && !!document.querySelector(k), "the editor doesn't open", 12000, knee);
    await wait(900);
    const place = () => b.run((k) => { const c = document.querySelector(`${k} circle`); return [Math.round(c.getAttribute("cx")), Math.round(c.getAttribute("cy"))]; }, knee);
    const was = await place();
    await b.run((k) => document.querySelector(k).scrollIntoView({ block: "center", behavior: "instant" }), knee);
    await b.drag(await b.find(`${knee} circle`), [-24, -6]);
    const now = await place();
    ok(Math.hypot(now[0] - was[0], now[1] - was[1]) > 5, `the knee doesn't move when dragged (${was} to ${now})`);
    await tap("Save model", "button");
    await open(await b.run(() => location.pathname + location.search));
    await until((k) => !!document.querySelector(k), "the saved model doesn't open again", 8000, knee);
    await wait(400);
    ok(String(await place()) === String(now), "the moved knee isn't kept");
    await picture("model");
  });

  await flow("PDF of a report", async () => {
    await open("/sample/valid_ffd/print");
    await b.run(() => {
      window.__files = [];
      const real = URL.createObjectURL;
      URL.createObjectURL = function (x) {
        window.__files.push([x.type, x.size]);
        return real.call(URL, x);
      };
      return true;
    });
    await tap("Download PDF");
    await until(() => (window.__files || []).some(([t, s]) => /pdf/.test(t) && s > 20000), "no PDF is made", 15000);
    await picture("print");
  });

  await flow("daylight, kept after a reload", async () => {
    await open("/home");
    await tap("Open menu");
    await tap("Daylight", "dialog[open] label");
    await open("/profile");
    await until(() => document.documentElement.getAttribute("data-theme") === "light", "the daylight theme isn't kept");
    await picture("daylight");
  });

  await flow("a browser that keeps nothing", async () => {
    const called = async (name) => (await b.frame(null), await b.run((n) => ((window.name = n), true), name));
    await called("keeps nothing");
    for (const path of ["/home", "/check", "/sessions", "/progress", "/profile", "/models", "/sample/valid_ffd"]) {
      await open(path);
      ok(await b.run(() => !!document.querySelector("h1")), `${path} doesn't open`);
      await errors(path);
    }
    await called("");
  });

  const clip = async () => {
    await open("/check");
    await until(() => !!document.querySelector("input[type=file]"), "the check page never gets ready");
    await b.type(await b.find("input[type=file]"), CLIP);
    // Asked once: which hand, how old (left as it is), and a clear yes. The sheet slides in first.
    await until(() => !!document.querySelector("dialog[open]"), "the first questions don't open");
    await wait(600);
    await fits("the first questions");
    await tap("Right-handed", "dialog[open] label");
    await tap("Agree and check it", "dialog[open] button");
    const started = Date.now();
    await wait(1500);
    await fits("while it reads the clip");
    await until(() => /\/report\//.test(location.pathname) || /can't|couldn't|failed|stopped/i.test(document.querySelector("h1")?.innerText ?? ""), "no answer within 100 seconds", 100000);
    if (!(await b.run(() => /\/report\//.test(location.pathname)))) return say(`the clip stopped: ${(await text()).replace(/\s+/g, " ").slice(0, 240)}`);
    await until(() => !!document.querySelector("#verdict"), "the report doesn't draw");
    const h1 = await b.run(() => document.querySelector("#verdict").innerText);
    console.log(`       ${Math.round((Date.now() - started) / 1000)} s: ${h1?.replace(/\s+/g, " ")}`);
    await wait(700);
    await fits("the answer");
    await picture("answer");
    // The ball and bat added afterwards: the same report, answered again, with what the batter wrote on it.
    const at = await b.run(() => location.pathname);
    await tap("Name and notes", "summary");
    await b.type(await b.find("input.field"), "Nets");
    await b.type(await b.find("textarea.field"), "Felt late");
    await tap("Tags", "label");
    await until(() => [...document.querySelectorAll("[role=status]")].some((e) => e.innerText === "Saved."), "a shot's notes aren't kept");
    await tap("Add ball and bat", "a");
    for (const skip of ["the stumps", "the bounce", "them meet", "the ball", "the bat"]) {
      await until((s) => [...document.querySelectorAll("button")].some((e) => e.innerText.startsWith(`I can't see ${s}`)), `the step for ${skip} doesn't open`, 8000, skip);
      await fits(`marking ${skip}`);
      await tap(`I can't see ${skip}`, "button");
    }
    await until((path) => location.pathname === path && !!document.querySelector("#verdict"), "marking the ball and bat doesn't come back to the report", 30000, at);
    ok((await text()).includes("Felt late"), "marking the ball and bat loses the batter's notes");
    await picture("marked");
  };
  await flow("a clip from upload to answer", clip);
  await resize(...ZOOMED);
  await flow("the same on a page zoomed to twice its size", async () => {
    // As a new person: the first questions are asked again.
    await open("/privacy");
    await b.run(() => (localStorage.clear(), true));
    await clip();
  });

  console.log(`  ${Math.round((Date.now() - t0) / 1000)} s`);
  await b.close();
}

try {
  for (const e of engines) await check(e);
} finally {
  proxy.close();
  if (server) try { process.kill(-server.pid); } catch {}
}
if (problems.length) {
  console.error(`\n${problems.length} problem${problems.length === 1 ? "" : "s"}:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log("\nNo problems.");
process.exit(0);
