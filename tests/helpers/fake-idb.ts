// As much of IndexedDB as the app's store uses, in memory, able to refuse what real browsers
// refuse: a picture (Safari's private windows), everything (storage full), or to exist at all.
// `hangs`: after a refusal it does what Safari does (WebKitGTK 2.52, seen 2026-12-25): it says so
// once, then neither completes nor aborts by itself. One transaction at a time, in the order they
// were asked for, as browsers run those that write to the same store.

type Rows = Map<string, unknown>;
type Handler = ((e?: unknown) => void) | null;
class Request<T> {
  result!: T;
  error: unknown = null;
  onsuccess: Handler = null;
  onerror: Handler = null;
  onblocked: Handler = null;
  onupgradeneeded: Handler = null;
}
class Range {
  constructor(readonly from: string, readonly to: string) {}
  static bound = (from: string, to: string) => new Range(from, to);
  has = (k: string) => k >= this.from && k <= this.to;
}

export function fakeIndexedDB(refuses: (value: unknown) => string | null = () => null, hangs = false) {
  const stores = new Map<string, { keyPath: string | null; rows: Rows }>();
  let open = 0;
  const later = (f: () => void) => setTimeout(f, 0);
  let queue: Promise<void> = Promise.resolve();

  const transaction = () => {
    const before = queue;
    let release = () => {};
    queue = new Promise((r) => (release = r));
    const inTurn = (f: () => void) => void before.then(() => later(f));
    const t = { oncomplete: null as Handler, onabort: null as Handler, onerror: null as Handler, error: null as unknown, abort: () => finish(new Error("aborted")), objectStore: (name: string) => storeOf(name) };
    const undo: Array<() => void> = [];
    let waiting = 0;
    let over = false;
    const finish = (error: unknown) => {
      if (over) return;
      over = true;
      if (error) undo.reverse().forEach((u) => u());
      t.error = error;
      release();
      later(() => (error ? t.onabort?.() : t.oncomplete?.()));
    };
    const ask = <T>(act: () => T, fails: string | null = null) => {
      const req = new Request<T>();
      waiting++;
      inTurn(() => {
        if (over) return;
        if (fails) {
          req.error = new Error(fails);
          req.onerror?.();
          t.onerror?.({ target: req });
          return hangs ? undefined : finish(req.error);
        }
        req.result = act();
        req.onsuccess?.();
        if (!--waiting) finish(null);
      });
      return req;
    };
    const storeOf = (name: string) => {
      const { keyPath, rows } = stores.get(name)!;
      const change = (key: string, act: () => void) => {
        const had = rows.has(key);
        const was = rows.get(key);
        undo.push(() => (had ? rows.set(key, was) : rows.delete(key)));
        act();
      };
      return {
        put: (value: unknown, key?: string) => {
          const k = key ?? String((value as Record<string, unknown>)[keyPath!]);
          return ask(() => change(k, () => rows.set(k, value)), refuses(value));
        },
        get: (key: string) => ask(() => rows.get(key)),
        getAll: () => ask(() => [...rows.values()]),
        delete: (key: string | Range) => ask(() => [...rows.keys()].filter((k) => (key instanceof Range ? key.has(k) : k === key)).forEach((k) => change(k, () => rows.delete(k)))),
      };
    };
    inTurn(() => waiting || finish(null));
    return t;
  };

  const db = {
    objectStoreNames: { contains: (n: string) => stores.has(n) },
    createObjectStore: (n: string, o?: { keyPath: string }) => (stores.set(n, { keyPath: o?.keyPath ?? null, rows: new Map() }), { createIndex: () => null }),
    transaction,
    close: () => void open--,
    onversionchange: null as Handler,
  };
  return {
    api: {
      open: () => {
        const req = new Request<typeof db>();
        later(() => {
          open++;
          req.result = db;
          if (!stores.size) req.onupgradeneeded?.();
          req.onsuccess?.();
        });
        return req;
      },
      deleteDatabase: () => {
        const req = new Request<undefined>();
        later(() => (open ? req.onblocked?.() : (stores.clear(), req.onsuccess?.())));
        return req;
      },
    },
    /** Connections left open: one would hold up "Delete everything". */
    left: () => open,
    rows: (name: string) => stores.get(name)?.rows ?? new Map<string, unknown>(),
    Range,
  };
}
