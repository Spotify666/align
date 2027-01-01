// For the browser checks: shots made by the engine's own generator (nobody's footage), put in a
// browser's storage as if they had been checked on that device.
import { createJiti } from "jiti";

const root = new URL("../../", import.meta.url).pathname;
const jiti = createJiti(import.meta.url, { alias: { "@": `${root}src` } });
const { SAMPLE_SPECS } = await jiti.import(`${root}src/lib/demo.ts`);
const { generate } = await jiti.import(`${root}src/engine/fixtures/generate.ts`);
const { analyze } = await jiti.import(`${root}src/engine/analyze.ts`);
const { encodeTracks } = await jiti.import(`${root}src/engine/tracks-codec.ts`);
const { newModel } = await jiti.import(`${root}src/lib/pose-starters.ts`);

/** A shot as this device would have saved it: any of the samples by its key. `options` are the generator's own (view, seed…). */
export async function generatedShot({ key = "valid_ffd", options = {}, id = crypto.randomUUID(), at = new Date().toISOString(), title = "", target, session = null, ...rest }) {
  const spec = SAMPLE_SPECS.find((s) => s.key === key);
  const asked = target ?? spec.target;
  const made = generate({ ...spec.options, ...options, id });
  const obs = { ...(spec.mutate ? spec.mutate(made) : made), ...(asked ? { target: asked } : {}) };
  const payload = analyze(obs, { analysisId: id, createdAt: at });
  return {
    stored: { id, createdAt: at, recordedAt: at, payload, title, notes: "", tags: [], representative: false, cloud: null, ...(session ? { session } : {}), ...rest },
    tracks: Buffer.from(await encodeTracks(obs)).toString("base64"),
  };
}

/** Puts them in the page's own IndexedDB (the page must be on the app's address). */
export const putShots = (page, rows) =>
  page.evaluate(async (list) => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open("align", 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore("analyses", { keyPath: "id" }).createIndex("recordedAt", "recordedAt");
        r.result.createObjectStore("tracks");
        r.result.createObjectStore("keyframes");
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    await new Promise((res, rej) => {
      const t = db.transaction(["analyses", "tracks"], "readwrite");
      for (const r of list) {
        t.objectStore("analyses").put(r.stored);
        t.objectStore("tracks").put(Uint8Array.from(atob(r.tracks), (c) => c.charCodeAt(0)), r.stored.id);
      }
      t.oncomplete = res;
      t.onerror = () => rej(t.error);
    });
    db.close();
  }, rows);

const DAY = 86400000;
/** Which shot they said some of them were: two Aline had right, one it had wrong. */
const ANSWERED = { 2: "front_foot_defence", 3: "front_foot_defence", 5: "cut" };
/** What a person has kept after ten weeks: ten shots, one of them another shot. */
export const tenShots = () =>
  Promise.all(Array.from({ length: 10 }, (_, i) =>
    generatedShot({ key: i === 4 ? "drive" : "valid_ffd", options: { seed: 20 + i }, id: `00000000-0000-4000-8000-0000000000${10 + i}`, at: new Date(Date.UTC(2026, 9, 1) + i * 7 * DAY).toISOString(), title: i % 3 ? "" : `Nets ${i + 1}`, ...(ANSWERED[i] ? { played: ANSWERED[i] } : {}) })));
/** A shot model of their own, as it starts. */
export const aModel = () => newModel({ name: "My defence", shot: "front_foot_defence", battingSide: "right", angles: "both", heightCm: 172 });
/** Puts a person's shots, models and answers about the batter on the device, as if they had been made there. */
export async function settle(page, base, { ageBand = null, shots = [], models = [] }) {
  await page.goto(`${base}/privacy`, { waitUntil: "load" });
  await page.evaluate(([m, a]) => {
    if (m.length) localStorage.setItem("align.pose-models", JSON.stringify(m));
    localStorage.setItem("align.profile.v1", JSON.stringify({ consentProcessing: true, ageBand: a, handedness: "right", heightCm: 172 }));
  }, [models, ageBand]);
  if (shots.length) await putShots(page, shots);
}

/** Someone signed in, with no server to have signed them in: their cookie for the app's own session reader. */
export function signedIn(base, id, email) {
  const now = Math.floor(Date.now() / 1000);
  const user = { id, aud: "authenticated", role: "authenticated", email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  const token = `x.${Buffer.from(JSON.stringify({ sub: id, exp: now + 3600 })).toString("base64url")}.y`;
  const session = { access_token: token, token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: "r", user };
  return { user, cookie: { name: "sb-uwhgahpsivwkvxmbchmk-auth-token", value: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`, domain: new URL(base).hostname, path: "/" } };
}
/** One faked answer of the account's server. */
export const answer = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

/** The account's server isn't part of these checks: signed out, and nothing in it. */
export const offlineAccount = (ctx) =>
  ctx.route(/supabase\.co/, (r) => {
    const auth = r.request().url().includes("/auth/");
    return r.fulfill({ status: auth ? 401 : 200, contentType: "application/json", body: auth ? "{}" : "[]" });
  });

/** The browser of someone who has answered the first questions before (which hand, and yes to reading the video here). */
export const answered = (ctx, profile = {}) =>
  ctx.addInitScript((p) => localStorage.getItem("align.profile.v1") ?? localStorage.setItem("align.profile.v1", JSON.stringify({ consentProcessing: true, handedness: "right", ...p })), profile);

/** A browser that can run the body models without a graphics card. */
export const SOFT_GL = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"];

const oneLine = (s) => s.replace(/\s+/g, " ").trim();
/**
 * Follows a check until the page leaves for `until` (null) or stops (what the screen says). Each step's
 * decision goes to `say` as it appears; asked which of two people bats, it takes the suggestion. Reads
 * the step from the page's own `data-step`, never from its words.
 */
export async function follow(page, until, say = () => {}, onStep = () => {}) {
  const said = new Set();
  const tell = (line) => said.has(line) || (said.add(line), say(line));
  for (const deadline = Date.now() + 900_000; Date.now() < deadline; await page.waitForTimeout(400)) {
    if (until.test(page.url())) return null;
    const step = await page.locator("[data-step]").first().getAttribute("data-step", { timeout: 2000 }).catch(() => null);
    if (step === "error" || step === "blocked") return oneLine(await page.locator("[data-step]").first().innerText());
    if (step === "batter") {
      tell("asked which one is the batter: took the suggestion");
      await page.getByRole("button", { name: /^(Analyse|Follow) this person$/ }).click({ timeout: 2000 }).catch(() => {});
    }
    for (const row of await page.locator("[aria-label='Analysis progress'] li:has(.step-note)").allInnerTexts().catch(() => [])) tell(`  ${oneLine(row)}`);
    await onStep();
  }
  throw new Error("no answer in 15 minutes");
}
