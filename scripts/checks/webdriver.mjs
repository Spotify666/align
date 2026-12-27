// One small way to drive three engines: Chrome's through Playwright, Safari's (WebKit) and Firefox's
// (Gecko) through WebDriver over HTTP, because the Playwright here comes with Chromium only.
//   FIREFOX=/path/firefox GECKODRIVER=/path/geckodriver     (default: on the PATH)
//   WEBKITDRIVER=/usr/bin/WebKitWebDriver MINIBROWSER=/…/MiniBrowser   (package webkit2gtk-driver)

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

const MINIBROWSER = process.env.MINIBROWSER ?? "/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser";
const ENGINES = {
  firefox: {
    name: "Firefox",
    driver: process.env.GECKODRIVER ?? "geckodriver",
    args: (port) => ["--port", port],
    options: () => ({ browserName: "firefox", "moz:firefoxOptions": { ...(process.env.FIREFOX ? { binary: process.env.FIREFOX } : {}), args: ["-headless"], prefs: { "ui.prefersReducedMotion": 0, "media.autoplay.default": 0, "webgl.force-enabled": true } } }),
    // Graphics worked out by the processor: a test machine has no graphics card.
    env: { LIBGL_ALWAYS_SOFTWARE: "1", MOZ_WEBGL_FORCE_EGL: "1" },
  },
  webkit: {
    name: "Safari's engine (WebKit)",
    driver: process.env.WEBKITDRIVER ?? "/usr/bin/WebKitWebDriver",
    args: (port) => [`--port=${port}`],
    options: () => ({ "webkitgtk:browserOptions": { binary: MINIBROWSER, args: ["--automation"] } }),
  },
};

const ELEMENT = "element-6066-11e4-a52e-4f735466cecf";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const KEYS = { Escape: "\uE00C", Enter: "\uE007", Tab: "\uE004", ArrowLeft: "\uE012", ArrowRight: "\uE014" };

async function chrome() {
  const { chromium } = await import("playwright").catch(() => import(process.env.PLAYWRIGHT_PATH ?? "/opt/node22/lib/node_modules/playwright/index.mjs"));
  const browser = await chromium.launch();
  const page = await browser.newPage();
  let at = page.mainFrame();
  const inPage = (how) => (fn, ...args) => at.evaluate(how, [String(fn), args]);
  return {
    name: `Chrome's engine ${browser.version()}`,
    go: (url) => page.goto(url),
    front: () => page.bringToFront(),
    run: inPage(([fn, args]) => (0, eval)(`(${fn})`)(...args)),
    later: inPage(([fn, args]) => new Promise((done) => (0, eval)(`(${fn})`)(...args, done))),
    size: (width, height) => page.setViewportSize({ width, height }),
    timeouts: async (ms) => page.setDefaultTimeout(ms),
    frame: async (css) => void (at = css ? await (await page.$(css)).contentFrame() : page.mainFrame()),
    find: async (css) => (await at.$(css)) ?? Promise.reject(new Error(`no such element: ${css}`)),
    click: (el) => el.click(),
    type: async (el, text) => ((await el.evaluate((e) => e.type === "file")) ? el.setInputFiles(text) : el.type(text)),
    drag: async (el, to) => {
      const r = await el.boundingBox();
      const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + to[0], y + to[1], { steps: 4 });
      await page.mouse.up();
    },
    key: (k) => page.keyboard.press(k),
    shot: () => page.screenshot(),
    close: () => browser.close(),
  };
}

/** Starts an engine ("chrome", "webkit", "firefox"); null when it isn't installed on this machine. */
export async function launch(engine) {
  if (engine === "chrome") return chrome();
  const e = ENGINES[engine];
  if (engine === "webkit" && !(existsSync(e.driver) && existsSync(MINIBROWSER))) return null;
  const port = String(4400 + Math.floor(Math.random() * 1500));
  const procs = [];
  const env = { ...process.env, ...e.env };
  if (engine === "webkit" && !env.DISPLAY) {
    env.DISPLAY = `:${90 + Math.floor(Math.random() * 400)}`;
    procs.push(spawn("Xvfb", [env.DISPLAY, "-screen", "0", "1600x1300x24"], { stdio: "ignore" }));
    await wait(700);
  }
  const driver = spawn(e.driver, e.args(port), { stdio: "ignore", env });
  procs.push(driver);
  const missing = await new Promise((r) => {
    driver.once("error", () => r(true));
    setTimeout(() => r(false), 700);
  });
  const stop = () => procs.forEach((p) => p.kill());
  if (missing) return stop(), null;

  const call = async (method, path, body) => {
    const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const { value } = await r.json();
    if (value?.error) throw new Error(`${value.error}: ${String(value.message).split("\n")[0]}`);
    return value;
  };
  let session = null;
  // A machine that has just started can take many seconds over its first browser.
  for (let i = 0; i < 100 && !session; i++) {
    session = await call("POST", "/session", { capabilities: { alwaysMatch: e.options() } }).catch(async (err) => {
      if (!/fetch failed/.test(String(err))) throw err;
      await wait(400);
      return null;
    });
  }
  if (!session) {
    stop();
    throw new Error(`${e.driver} never answered${driver.exitCode === null ? "" : `: it stopped (${driver.exitCode})`}`);
  }
  const at = `/session/${session.sessionId}`;
  const own = await call("GET", `${at}/window`);
  const run = (fn, ...args) => call("POST", `${at}/execute/sync`, { script: `return (${fn}).apply(null, arguments)`, args });
  return {
    name: `${e.name} ${session.capabilities.browserVersion ?? ""}`.trim(),
    go: (url) => call("POST", `${at}/url`, { url }),
    /** Back to the app's own tab: Firefox opens a downloaded PDF in a new one, and a page behind it is asleep. */
    front: () => call("POST", `${at}/window`, { handle: own }),
    /** Runs a function in the page (or the frame chosen) and returns what it returns. */
    run,
    /** The same, for a function that takes a callback last. */
    later: (fn, ...args) => call("POST", `${at}/execute/async`, { script: `(${fn}).apply(null, arguments)`, args }),
    size: (width, height) => call("POST", `${at}/window/rect`, { width, height }),
    timeouts: (script) => call("POST", `${at}/timeouts`, { script, pageLoad: 60000, implicit: 0 }),
    frame: async (css) => {
      await call("POST", `${at}/frame`, { id: null });
      if (css) await call("POST", `${at}/frame`, { id: await call("POST", `${at}/element`, { using: "css selector", value: css }) });
    },
    find: (css) => call("POST", `${at}/element`, { using: "css selector", value: css }),
    /** A real click, where the element is. */
    click: (el) => call("POST", `${at}/element/${el[ELEMENT]}/click`, {}),
    type: (el, text) => call("POST", `${at}/element/${el[ELEMENT]}/value`, { text }),
    /** A press on an element, moved by this many pixels, and let go. */
    drag: async (el, to) => {
      const move = (x, y, duration) => ({ type: "pointerMove", duration, origin: el, x: Math.round(x), y: Math.round(y) });
      await call("POST", `${at}/actions`, { actions: [{ type: "pointer", id: "mouse", parameters: { pointerType: "mouse" }, actions: [move(0, 0, 0), { type: "pointerDown", button: 0 }, move(to[0] / 2, to[1] / 2, 60), move(to[0], to[1], 60), { type: "pointerUp", button: 0 }] }] });
    },
    key: (k) => call("POST", `${at}/actions`, { actions: [{ type: "key", id: "keys", actions: [{ type: "keyDown", value: KEYS[k] }, { type: "keyUp", value: KEYS[k] }] }] }),
    shot: async () => Buffer.from(await call("GET", `${at}/screenshot`), "base64"),
    close: async () => {
      await call("DELETE", at).catch(() => {});
      stop();
    },
  };
}
