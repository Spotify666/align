"use client";
// The visitors page. Open to anyone, it shows totals only: people, visits and time, and over
// the last 30 days where they came from, what they used and what they did (visits_overview).
// With the owner's private link (?k=…, remembered on that device) it also shows every visit
// in full: time, place, IP, device, time spent and each step (visits_full).

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { VISITS_OFF } from "@/lib/visit";
import { Fold } from "./common/fold";
import { Chevron } from "./icons";

type Totals = { visits: number; visitors: number; median_ms: number | null };
type Item = { k: string; n: number };
type Lists = Partial<Record<"countries" | "devices" | "systems" | "browsers" | "sources" | "pages" | "results" | "failures" | "taps", Item[]>>;
type Overview = { day: Totals; week: Totals; month: Totals; analyses: number; lists: Lists };
type Visit = {
  id: string;
  visitor: string;
  started_at: string;
  active_ms: number;
  ip: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  device: string | null;
  os: string | null;
  browser: string | null;
  screen: string | null;
  lang: string | null;
  referrer: string | null;
  paths: string[];
  events: Array<{ t: number; k: string; d?: string }>;
};

/** The private link's key, remembered on this device. */
const KEY = "align:visits-key";
const PAGE = 100;

const regionNames = (() => {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" });
  } catch {
    return null;
  }
})();

const country = (code: string) => {
  if (code === "?") return "Unknown";
  try {
    return regionNames?.of(code) ?? code;
  } catch {
    return code;
  }
};

export function duration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${s % 60} s`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

// Plain names for what the log records.
const PAGE_NAMES: Record<string, string> = {
  "/": "Opening page",
  "/home": "Home",
  "/analyse": "Check your shot",
  "/check": "Check your shot",
  "/check/pair": "Two phones",
  "/report/…": "A report",
  "/angles": "Both angles",
  "/sessions": "Your shots",
  "/progress": "Progress",
  "/profile": "Profile",
  "/library": "Reference library",
  "/models": "Shot models",
  "/models/edit": "Shot model editor",
  "/models/motion": "Shots in motion",
  "/guide": "How to film",
  "/science": "How it's measured",
  "/privacy": "Privacy",
  "/visitors": "Visitors",
  "/sample": "Sample results",
  "/design": "Screens and flows",
  "/coach": "Coach",
  "/signin": "Sign in",
};
export const pageName = (k: string) => {
  const path = k.split("?")[0]!;
  return PAGE_NAMES[path.startsWith("/report/") ? "/report/…" : path] ?? k;
};

/** A button's own words, without the smaller line under them (the log keeps both). */
export function tapName(k: string): string {
  if (/^I am under 18/i.test(k)) return "Under 18: parent agreed";
  if (/^Analyse my movement|^Agree/i.test(k)) return "Agreed to read the movement on this device";
  const m = /^(.+?[a-z0-9.)])\s+(?=[A-Z])/.exec(k);
  return m ? m[1]! : k;
}

/** A recorded result ("graded", "back-foot defence: shot unclear") as its shot and a plain outcome. */
export function readResult(k: string): { shot: string; outcome: string } {
  const m = /^(.*?): (.*)$/.exec(k);
  const shot = m ? m[1]! : "front-foot defence";
  const raw = m ? m[2]! : k;
  const outcome =
    raw === "graded" ? "scored" : raw === "shot unclear" ? "couldn't tell the shot" : raw === "capture not usable" ? "video not usable" : raw.startsWith("not a ") ? "another shot" : raw;
  return { shot: shot[0]!.toUpperCase() + shot.slice(1), outcome };
}

const sum = (items: Item[]) => items.reduce((s, it) => s + it.n, 0);
/** Items with the same plain name added together, most first. */
function merged(items: Item[] | undefined, name: (k: string) => string): Item[] {
  const by = new Map<string, number>();
  for (const it of items ?? []) by.set(name(it.k), (by.get(name(it.k)) ?? 0) + it.n);
  return [...by].map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n);
}

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function describe(e: { k: string; d?: string }): string {
  const d = e.d ?? "";
  switch (e.k) {
    case "page":
      return `Opened ${pageName(d)}`;
    case "tap":
      return `Tapped “${tapName(d)}”`;
    case "analyse":
      return `Analysed ${d}`;
    case "result":
      return `Result: ${d}`;
    case "failed":
      return `Couldn't analyse: ${d}`;
    default:
      return d ? `${e.k}: ${d}` : e.k;
  }
}

export function Visitors() {
  const [data, setData] = useState<Overview | null>(null);
  const [failed, setFailed] = useState(false);
  const [counted, setCounted] = useState(true);
  const [key, setKey] = useState<string | null>(null);
  const [rows, setRows] = useState<Visit[] | null>(null);
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  async function loadRows(k: string, from: number) {
    const { data: d, error } = await supabase().rpc("visits_full", { p_key: k, p_offset: from, p_limit: PAGE });
    if (error) return;
    const got = (d ?? []) as Visit[];
    setRows((r) => (from === 0 ? got : [...(r ?? []), ...got]));
    setMore(got.length === PAGE);
  }

  useEffect(() => {
    void (async () => {
      let k: string | null = null;
      let off = false;
      try {
        off = localStorage.getItem(VISITS_OFF) === "off";
        k = new URLSearchParams(location.search).get("k") || localStorage.getItem(KEY);
        if (k) localStorage.setItem(KEY, k);
      } catch {
        // Storage blocked.
      }
      setCounted(!off);
      if (k) {
        setKey(k);
        void loadRows(k, 0);
      }
      const { data: d, error } = await supabase().rpc("visits_overview");
      const got = d as Overview | null;
      if (error || !got?.month || !got.lists) setFailed(true);
      else setData(got);
    })();
  }, []);

  const toggleCounted = () => {
    const next = !counted;
    try {
      if (next) localStorage.removeItem(VISITS_OFF);
      else localStorage.setItem(VISITS_OFF, "off");
    } catch {
      // Storage blocked.
    }
    setCounted(next);
  };

  return (
    <div className="mx-auto max-w-2xl px-4 pb-14 pt-6 sm:px-6 sm:pt-10">
      <h1 className="display text-title sm:text-5xl">Visitors</h1>
      <p className="mt-3 text-lg text-fg-muted">Who used Aline. One person is one phone or computer, and bots aren&apos;t counted.</p>
      {failed && <p role="alert" className="mt-6 text-bad">The numbers couldn&apos;t be loaded. Check your connection and try again.</p>}
      {!data && !failed && <p className="mt-6 text-fg-muted" role="status">Counting…</p>}
      {data && (
        <>
          <table className="mt-7 w-full table-fixed text-[min(1rem,7vw)]">
            <thead>
              <tr className="border-b border-line text-[min(0.9375rem,6.5vw)] text-fg-muted">
                <th scope="col" className="w-[31%] py-2.5 text-left font-medium"><span className="sr-only">What is counted</span></th>
                {["Today", "7 days", "30 days"].map((h) => <th key={h} scope="col" className="py-2.5 text-right font-medium">{h}</th>)}
              </tr>
            </thead>
            <tbody className="num divide-y divide-line border-b border-line">
              {(
                [
                  ["People", (t: Totals) => String(t.visitors)],
                  ["Visits", (t: Totals) => String(t.visits)],
                  ["Usual stay", (t: Totals) => (t.median_ms ? duration(t.median_ms) : "–")],
                ] as const
              ).map(([label, value]) => (
                <tr key={label}>
                  <th scope="row" className="py-3 text-left font-normal text-fg-muted">{label}</th>
                  {[data.day, data.week, data.month].map((t, i) => <td key={i} className={`py-3 text-right ${label === "People" ? "text-2xl font-semibold" : ""}`}>{value(t)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>

          {rows && rows.length > 0 && <VisitList rows={rows} open={open} setOpen={setOpen} />}
          {rows && more && key && <button type="button" className="btn btn-ghost mt-5 w-full" onClick={() => void loadRows(key, rows.length)}>Show more visits</button>}

          <h2 className="display mt-11 text-2xl sm:text-3xl">In the last 30 days</h2>
          <div className="mt-3 border-t border-line">
            <Fold as="h3" title="Shots checked" hint={data.analyses === 1 ? "1 started" : `${data.analyses} started`}>
              <Results items={data.lists.results} />
              {!!data.lists.failures?.length && (
                <>
                  <h4 className="mb-2 mt-6 font-semibold">Stopped without a result</h4>
                  <Rows items={merged(data.lists.failures, (k) => k)} />
                </>
              )}
            </Fold>
            <Fold as="h3" title="Where people came from" hint={merged(data.lists.countries, country).slice(0, 3).map((c) => c.k).join(", ") || "Nothing yet"}>
              <Rows items={merged(data.lists.countries, country)} />
              <Named title="Devices" items={merged(data.lists.devices, (k) => (k === "Desktop" ? "Computer" : k))} />
              <Named title="Systems" items={merged(data.lists.systems, (k) => k)} />
              <Named title="Browsers" items={merged(data.lists.browsers, (k) => k)} />
              <Named title="How they arrived" items={merged(data.lists.sources, (k) => (k === "direct" ? "Typed the address or opened the app" : `From ${k}`))} />
            </Fold>
            <Fold as="h3" title="Pages opened" hint={merged(data.lists.pages, pageName)[0]?.k ?? "Nothing yet"}>
              <Rows items={merged(data.lists.pages, pageName)} />
            </Fold>
            <Fold as="h3" title="Buttons used most" hint={merged(data.lists.taps, tapName)[0]?.k ?? "Nothing yet"}>
              <Rows items={merged(data.lists.taps, tapName).slice(0, 8)} />
            </Fold>
          </div>
        </>
      )}
      {/* What sits under the numbers comes with them, so nothing on the page moves when they arrive. */}
      <div className={data || failed ? undefined : "invisible"}>
        <p className="mt-9 text-fg-muted">{rows ? "Single visits show only on this device's private link." : "Totals only: no IP addresses, towns or single visits."}</p>
        <button type="button" className="btn btn-ghost mt-4" onClick={toggleCounted}>{counted ? "Don't count this device" : "Count this device again"}</button>
      </div>
    </div>
  );
}

function place(v: Visit): string {
  return [v.city, v.region && v.region !== v.city ? v.region : null, v.country ? country(v.country) : null].filter(Boolean).join(", ") || "Unknown";
}

/** A list of names and numbers. */
function Rows({ items }: { items: Item[] }) {
  if (!items.length) return <p className="text-fg-muted">Nothing yet.</p>;
  return (
    <ul className="divide-y divide-line border-y border-line">
      {items.map((it) => (
        <li key={it.k} className="flex items-baseline justify-between gap-4 py-2.5">
          <span className="min-w-0 break-words">{it.k}</span>
          <span className="num shrink-0 text-fg-muted">{it.n}</span>
        </li>
      ))}
    </ul>
  );
}

const Named = ({ title, items }: { title: string; items: Item[] }) =>
  items.length ? (
    <>
      <h4 className="mb-2 mt-6 font-semibold">{title}</h4>
      <Rows items={items} />
    </>
  ) : null;

/** Results by shot: each defence, and how many got each answer. */
function Results({ items }: { items: Item[] | undefined }) {
  const byShot = new Map<string, Item[]>();
  for (const it of items ?? []) {
    const { shot, outcome } = readResult(it.k);
    const list = byShot.get(shot) ?? [];
    const same = list.find((x) => x.k === outcome);
    if (same) same.n += it.n;
    else list.push({ k: outcome, n: it.n });
    byShot.set(shot, list);
  }
  if (!byShot.size) return <p className="text-fg-muted">No results yet.</p>;
  return (
    <div className="space-y-6">
      {[...byShot].map(([shot, list]) => (
        <section key={shot}>
          <h4 className="mb-2 font-semibold">{shot} <span className="num font-normal text-fg-muted">{sum(list)}</span></h4>
          <Rows items={list.sort((a, b) => b.n - a.n).map((x) => ({ ...x, k: x.k[0]!.toUpperCase() + x.k.slice(1) }))} />
        </section>
      ))}
    </div>
  );
}

/** Every visit, newest first, one row each; open one for its steps. Only behind the owner's private link. */
function VisitList({ rows, open, setOpen }: { rows: Visit[]; open: string | null; setOpen: (id: string | null) => void }) {
  // A visit is "returning" when the same browser came before.
  const seen = new Set<string>();
  const returning = new Set<string>();
  for (let i = rows.length - 1; i >= 0; i--) {
    if (seen.has(rows[i]!.visitor)) returning.add(rows[i]!.id);
    seen.add(rows[i]!.visitor);
  }
  const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  return (
    <section className="mt-11">
      <h2 className="display text-2xl sm:text-3xl">Every visit</h2>
      <p className="mt-1 text-fg-muted">{rows.length}{rows.length % PAGE === 0 ? " or more" : ""}, newest first</p>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {rows.map((r) => {
          const at = new Date(r.started_at);
          const isOpen = open === r.id;
          const actions = r.events.filter((e) => e.k !== "page").length;
          const device = [r.device === "Desktop" ? "Computer" : r.device, r.os, r.browser].filter(Boolean).join(", ");
          return (
            <li key={r.id}>
              <button type="button" className="flex w-full items-center gap-4 py-3.5 text-left hover:bg-tint" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.id)}>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="num font-medium">{at.toLocaleDateString(undefined, { day: "numeric", month: "short" })}, {at.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</span>
                    <span className="num shrink-0 text-fg-muted">{duration(r.active_ms)}</span>
                  </span>
                  <span className="block text-fg-muted">{place(r)}</span>
                  <span className="block text-sm text-fg-muted">{device || "Unknown device"}</span>
                  <span className="block text-sm text-fg-muted">{count(r.paths.length, "page")}, {count(actions, "action")}{returning.has(r.id) ? ", came before" : ""}</span>
                </span>
                <Chevron size={20} className={`shrink-0 text-fg-subtle transition-transform duration-200 ${isOpen ? "rotate-90" : ""}`} />
              </button>
              {isOpen && (
                <div className="pb-5 text-sm">
                  <ol className="space-y-1">
                    {r.events.map((e, i) => (
                      <li key={i} className="flex gap-3">
                        <span className="num w-11 shrink-0 text-fg-subtle">{clock(e.t)}</span>
                        <span className="min-w-0 break-words text-fg-muted">{describe(e)}</span>
                      </li>
                    ))}
                  </ol>
                  <ul className="mt-3 text-fg-subtle">
                    {[r.referrer ? `From ${r.referrer}` : "Typed the address or opened the app", r.screen && `Screen ${r.screen}`, r.lang && `Language ${r.lang}`, r.ip && `IP ${r.ip}`, `Visitor ${r.visitor}`].filter(Boolean).map((t) => <li key={String(t)} className="break-words">{t}</li>)}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
