// What a device keeps, in browsers that keep things, browsers that refuse pictures (Safari's private
// windows) and browsers that keep nothing: a finished check is never lost at the last step.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { safariClears } from "@/lib/device";
import type { StoredAnalysis } from "@/lib/store";
import { fakeIndexedDB } from "./helpers/fake-idb";

const shot = (id: string, at = "2026-12-20T10:00:00.000Z") => ({ id, recordedAt: at, createdAt: at, title: id, notes: "", tags: [], representative: false, cloud: null, payload: {} }) as unknown as StoredAnalysis;
const picture = () => new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" });
const tracks = new Uint8Array([7, 8, 9]);

/** The store as a page just opened in this browser sees it. */
async function browser(refuses?: (value: unknown) => string | null, hangs = false) {
  const idb = fakeIndexedDB(refuses, hangs);
  vi.resetModules();
  const small = new Map<string, string>();
  vi.stubGlobal("indexedDB", idb.api);
  vi.stubGlobal("IDBKeyRange", idb.Range);
  vi.stubGlobal("navigator", { userAgent: "test" });
  vi.stubGlobal("localStorage", { getItem: (k: string) => small.get(k) ?? null, setItem: (k: string, v: string) => void small.set(k, v), removeItem: (k: string) => void small.delete(k) });
  vi.stubGlobal("window", globalThis);
  return { idb, small, store: await import("@/lib/store") };
}
beforeEach(() => void vi.spyOn(console, "warn").mockImplementation(() => undefined));
afterEach(() => (vi.unstubAllGlobals(), vi.restoreAllMocks()));

describe("a report on this device", () => {
  it("is kept, listed newest first, changed and deleted with everything of its own", async () => {
    const { idb, store } = await browser();
    await store.saveAnalysis(shot("a", "2026-12-01T10:00:00.000Z"), tracks, { 3: picture(), 9: picture() });
    await store.saveAnalysis(shot("b"), tracks, { 3: picture() });
    expect((await store.listAnalyses()).map((s) => s.id)).toEqual(["b", "a"]);
    await store.updateAnalysis("a", { title: "Nets" });
    expect((await store.getAnalysis("a"))!.title).toBe("Nets");
    expect(Object.keys(await store.getKeyframes("a", [3, 9, 12]))).toEqual(["3", "9"]);
    expect(store.isUnkept("a")).toBe(false);
    await store.deleteAnalysis("a");
    expect(await store.getAnalysis("a")).toBeUndefined();
    expect([...idb.rows("keyframes").keys()]).toEqual(["b:3"]);
    expect([...idb.rows("tracks").keys()]).toEqual(["b"]);
    expect(idb.left()).toBe(0);
  });

  it("keeps both of two changes made at the same moment", async () => {
    const { store } = await browser();
    await store.saveAnalysis(shot("a"), tracks, {});
    await Promise.all([store.updateAnalysis("a", { notes: "Felt late" }), store.updateAnalysis("a", { representative: true }), store.updateAnalysis("gone", { notes: "x" })]);
    expect(await store.getAnalysis("a")).toMatchObject({ notes: "Felt late", representative: true });
    expect(await store.getAnalysis("gone")).toBeUndefined();
  });

  it.each([["and cancels", false], ["and hangs, as Safari does", true]])("is kept with its pictures where a browser won't store a Blob %s", async (_, hangs) => {
    const { idb, store } = await browser((v) => (v instanceof Blob ? "Error preparing Blob/File data" : null), hangs);
    await store.saveAnalysis(shot("a"), tracks, { 3: picture() });
    expect(store.isUnkept("a")).toBe(false);
    expect(idb.rows("keyframes").get("a:3")).toMatchObject({ type: "image/jpeg" });
    expect(Object.keys(await store.getKeyframes("a", [3]))).toEqual(["3"]);
  });

  it("is still there for this visit when the browser stores nothing", async () => {
    const full = await browser(() => "QuotaExceededError", true);
    const { store } = full;
    await store.saveAnalysis(shot("a"), tracks, { 3: picture() });
    expect(full.idb.rows("analyses").size).toBe(0);
    vi.stubGlobal("indexedDB", { open: () => { throw new Error("SecurityError"); } });
    await store.saveAnalysis(shot("b", "2026-12-21T10:00:00.000Z"), tracks, { 3: picture() });
    for (const id of ["a", "b"]) {
      expect(store.isUnkept(id)).toBe(true);
      expect((await store.getAnalysis(id))!.id).toBe(id);
      expect(await store.getTracks(id)).toBe(tracks);
      expect(Object.keys(await store.getKeyframes(id, [3]))).toEqual(["3"]);
    }
    await store.updateAnalysis("a", { notes: "off stump" });
    expect((await store.getAnalysis("a"))!.notes).toBe("off stump");
    expect((await store.listAnalyses()).map((s) => s.id)).toEqual(["b", "a"]);
    await store.deleteAnalysis("a");
    expect(await store.getAnalysis("a")).toBeUndefined();
  });

  it("goes with everything else when everything is deleted, and nothing holds that up", async () => {
    const { idb, small, store } = await browser();
    const models = await import("@/lib/pose-models");
    await store.saveAnalysis(shot("a"), tracks, { 3: picture() });
    store.saveProfile({ ...store.DEFAULT_PROFILE, handedness: "left" });
    const starters = await import("@/lib/pose-starters");
    models.saveModel(starters.newModel({ name: "Mine", shot: "front_foot_defence", battingSide: "right", angles: "both" as never, heightCm: null }));
    small.set("align.theme", "light");
    await store.deleteEverything();
    expect(idb.rows("analyses").size).toBe(0);
    expect(store.loadProfile()).toEqual(store.DEFAULT_PROFILE);
    expect(models.listModels()).toEqual([]);
    expect([...small.keys()]).toEqual(["align.theme"]);
  });

  it("fails out loud when a list can't be read, so no one is told it's empty", async () => {
    const { store } = await browser();
    vi.stubGlobal("indexedDB", { open: () => { const r = { onerror: null as null | (() => void), error: new Error("lost") }; setTimeout(() => r.onerror?.(), 0); return r; } });
    await expect(store.listAnalyses()).rejects.toThrow("lost");
  });
});

describe("the profile and shot models", () => {
  it("last for the visit where the browser won't keep them", async () => {
    const { store } = await browser();
    const no = () => { throw new Error("SecurityError"); };
    vi.stubGlobal("localStorage", { getItem: no, setItem: no, removeItem: no });
    expect(store.loadProfile()).toEqual(store.DEFAULT_PROFILE);
    store.saveProfile({ ...store.DEFAULT_PROFILE, handedness: "left", ageBand: "u13" });
    expect(store.loadProfile()).toMatchObject({ handedness: "left", ageBand: "u13" });
    const models = await import("@/lib/pose-models");
    expect(models.chosenModelId()).toBeNull();
  });
});

describe("Safari's 7 days", () => {
  const says = (userAgent: string, more: object = {}, installed = false) => safariClears({ userAgent, ...more }, installed);
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
  const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";
  it("are said only in Safari, and not once Aline is on the Home Screen", () => {
    expect(says(IPHONE)).toBe("phone");
    expect(says(MAC)).toBe("computer");
    expect(says(MAC, { maxTouchPoints: 5 })).toBe("phone"); // an iPad
    expect(says(IPHONE, { standalone: true })).toBeNull();
    expect(says(MAC, {}, true)).toBeNull();
    expect(says("Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36")).toBeNull();
    expect(says("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36")).toBeNull();
    expect(says("Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0")).toBeNull();
  });
});

describe("a shot checked again with the ball and bat marked", () => {
  const was = {
    ...shot("a"),
    title: "Nets, Tuesday",
    notes: "Felt late",
    tags: ["nets"],
    representative: true,
    otherAngle: "side",
    sharedProfileId: "shared",
    session: { level: "amateur", focusAreas: ["footwork"], intended: null, modelId: "mine", view: "young" },
  } as unknown as StoredAnalysis;
  const next = (id: string) => ({ ...shot(id), title: "clip", payload: { fresh: true }, session: { level: null, focusAreas: [], intended: null, modelId: null } }) as unknown as StoredAnalysis;

  it("takes the new result and keeps everything the batter wrote and chose", async () => {
    const { checkedAgain } = (await browser()).store;
    const kept = checkedAgain(was, next("a"));
    expect(kept.payload).toEqual({ fresh: true });
    expect(kept).toMatchObject({ id: "a", title: "Nets, Tuesday", notes: "Felt late", tags: ["nets"], representative: true, otherAngle: "side", sharedProfileId: "shared", session: { level: "amateur", focusAreas: ["footwork"], modelId: "mine", view: "young" } });
  });

  it("is one more report when the first is in the account: not the shared one, not said to be saved there", async () => {
    const { checkedAgain } = (await browser()).store;
    const kept = checkedAgain({ ...was, cloud: { syncedAt: "2026-12-20T10:00:00.000Z" } }, next("b"));
    expect(kept).toMatchObject({ id: "b", title: "Nets, Tuesday", notes: "Felt late", cloud: null });
    expect(kept.sharedProfileId).toBeUndefined();
  });

  it("says which shot it is for as this check left it, and a first check is saved as it is", async () => {
    const { checkedAgain } = (await browser()).store;
    const named = { ...next("a"), session: { level: null, focusAreas: [], intended: "back_foot_defence" } } as unknown as StoredAnalysis;
    expect(checkedAgain(was, named).session?.intended).toBe("back_foot_defence");
    expect(checkedAgain(was, next("a")).session?.intended).toBeNull();
    const first = next("a");
    expect(checkedAgain(undefined, first)).toBe(first);
  });
});
