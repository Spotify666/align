// For the browser checks: shots made by the engine's own generator (nobody's footage), put in a
// browser's storage as if they had been checked on that device.
import { createJiti } from "jiti";

const root = new URL("../../", import.meta.url).pathname;
const jiti = createJiti(import.meta.url, { alias: { "@": `${root}src` } });
const { FIXTURE_SPECS } = await jiti.import(`${root}src/engine/fixtures/index.ts`);
const { BACK_FOOT_SAMPLES } = await jiti.import(`${root}src/lib/demo.ts`);
const { generate } = await jiti.import(`${root}src/engine/fixtures/generate.ts`);
const { analyze } = await jiti.import(`${root}src/engine/analyze.ts`);
const { encodeTracks } = await jiti.import(`${root}src/engine/tracks-codec.ts`);

/** A shot as this device would have saved it: any of the samples by its key. `options` are the generator's own (view, seed…). */
export async function generatedShot({ key = "valid_ffd", options = {}, id = crypto.randomUUID(), at = new Date().toISOString(), title = "", target, session = null, ...rest }) {
  const back = BACK_FOOT_SAMPLES.find((s) => s.key === key);
  const spec = back ?? FIXTURE_SPECS.find((s) => s.key === key);
  const asked = target ?? (back ? "back_foot_defence" : undefined);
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

/** The account's server isn't part of these checks: signed out, and nothing in it. */
export const offlineAccount = (ctx) =>
  ctx.route(/supabase\.co/, (r) => {
    const auth = r.request().url().includes("/auth/");
    return r.fulfill({ status: auth ? 401 : 200, contentType: "application/json", body: auth ? "{}" : "[]" });
  });
