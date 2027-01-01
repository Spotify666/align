"use client";
// Your shots: every one checked, newest first, by the day it was played. A row says which shot it
// was and the one thing worth knowing about it, and opens its report; naming it and adding notes
// live there. Shots kept only in the account stand in the same list.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CantRead } from "@/components/common/cant-read";
import { PageLoading } from "@/components/common/page-loading";
import type { AnalysisStatus, TargetShot } from "@/engine/types";
import { currentUser } from "@/lib/cloud";
import { safariClears } from "@/lib/device";
import { ownTitle, shotWords } from "@/lib/shot-words";
import { listAnalyses, loadProfile, type StoredAnalysis } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";
import { Chevron } from "../icons";
import { STATUS_META, statusLabel } from "../report/status";
import { HowRight } from "./how-right";
import { ShotThumb } from "./shot-thumb";

type CloudRow = { id: string; recorded_at: string; title: string | null; status: AnalysisStatus; requested_shot: TargetShot | null };
interface Row {
  id: string;
  at: string;
  status: AnalysisStatus;
  title: string;
  words: string;
  /** Everything a search looks through. */
  text: string;
  shot: StoredAnalysis | null;
}

const RESULTS: AnalysisStatus[] = ["valid", "invalid_for_requested_analysis", "uncertain_shot", "capture_failed"];
/** A list this short is read at a glance: searching it would only be in the way. */
const SEARCH_FROM = 8;

const dayOf = (iso: string) => {
  const d = new Date(iso);
  const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ago = Math.round((midnight(new Date()) - midnight(d)) / 86_400_000);
  if (ago === 0) return "Today";
  if (ago === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "long", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
};

export function SessionsPage() {
  const [shots, setShots] = useState<StoredAnalysis[] | null>(null);
  const [unread, setUnread] = useState(false);
  const [cloud, setCloud] = useState<CloudRow[]>([]);
  const [find, setFind] = useState("");
  const [result, setResult] = useState<AnalysisStatus | "all">("all");

  useEffect(() => {
    listAnalyses()
      .then(setShots)
      .catch(() => {
        setUnread(true);
        setShots([]);
      });
    currentUser()
      .then(async (u) => {
        if (!u) return;
        const { data } = await supabase()
          .from("analyses")
          .select("id, recorded_at, title, status, requested_shot")
          .eq("owner_id", u.id)
          .order("recorded_at", { ascending: false })
          .limit(100);
        setCloud((data as CloudRow[]) ?? []);
      })
      .catch(() => null);
  }, []);

  const rows = useMemo<Row[]>(() => {
    const profile = loadProfile();
    const here = (shots ?? []).map((a) => {
      // Named again on another phone: the account knows, unless this phone has a newer name to send.
      const there = a.cloud && !a.cloud.behind ? cloud.find((c) => c.id === a.id)?.title : null;
      const title = ownTitle({ title: there ?? a.title }) ?? statusLabel(a.payload);
      const words = shotWords(a, profile);
      return { id: a.id, at: a.recordedAt, status: a.payload.analysis_status, title, words, text: `${title} ${statusLabel(a.payload)} ${words} ${a.notes} ${a.tags.join(" ")}`.toLowerCase(), shot: a };
    });
    const known = new Set(here.map((r) => r.id));
    const away = cloud.filter((c) => !known.has(c.id)).map((c) => {
      const label = statusLabel({ analysis_status: c.status, mode: "video", requested_shot: c.requested_shot ?? "front_foot_defence" });
      const title = ownTitle({ title: c.title ?? "" }) ?? label;
      return { id: c.id, at: c.recorded_at, status: c.status, title, words: "In your account", text: `${title} ${label}`.toLowerCase(), shot: null };
    });
    return [...here, ...away].sort((a, b) => b.at.localeCompare(a.at));
  }, [shots, cloud]);

  if (shots === null) return <PageLoading what="Reading your shots from this device…" width="max-w-3xl" />;

  const clears = shots.length > 0 ? safariClears() : null;
  const needle = find.trim().toLowerCase();
  const found = rows.filter((r) => (result === "all" || r.status === result) && (!needle || r.text.includes(needle)));
  const days = found.reduce<Array<{ day: string; rows: Row[] }>>((ds, r) => {
    const day = dayOf(r.at);
    if (ds.at(-1)?.day === day) ds.at(-1)!.rows.push(r);
    else ds.push({ day, rows: [r] });
    return ds;
  }, []);

  return (
    <div className="mx-auto max-w-3xl px-4 pb-14 pt-6 sm:px-6 sm:pt-10">
      <h1 className="display text-title sm:text-5xl">Your shots</h1>

      {unread && <CantRead what="your shots" />}
      {rows.length === 0 && !unread && (
        <div className="mt-5 max-w-xl">
          <p className="text-lg">Every shot you check is kept here, on this device.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/check" className="btn btn-primary btn-lg">Check your shot</Link>
            <Link href="/sample" className="btn btn-ghost btn-lg">Sample results</Link>
          </div>
        </div>
      )}
      {rows.length > 0 && (
        <>
          {rows.length >= SEARCH_FROM && (
            <div className="mt-5 flex gap-2 big:flex-col">
              <input type="search" className="field min-w-0 flex-1 big:flex-none" placeholder="Find a shot" value={find} onChange={(e) => setFind(e.target.value)} aria-label="Find a shot by its name, notes or tags" />
              <select className="field !w-auto max-w-[45%] shrink-0 big:!w-full big:max-w-none" value={result} onChange={(e) => setResult(e.target.value as AnalysisStatus | "all")} aria-label="Which results">
                <option value="all">All results</option>
                {RESULTS.map((s) => (
                  <option key={s} value={s}>{STATUS_META[s].short}</option>
                ))}
              </select>
            </div>
          )}
          {found.length === 0 && (
            <p className="mt-8 text-lg" role="status">
              No shot like that.{" "}
              <button type="button" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4" onClick={() => { setFind(""); setResult("all"); }}>
                Show them all
              </button>
            </p>
          )}
          {days.map((d) => (
            <section key={d.day} aria-label={d.day} className="mt-8">
              <h2 className="text-sm font-semibold text-fg-muted">{d.day}</h2>
              <ul className="mt-2 divide-y divide-line border-y border-line">
                {d.rows.map((r) => (
                  <li key={r.id}>
                    <Link href={`/report/${r.id}`} prefetch={false} className="flex items-center gap-4 py-3.5 hover:bg-tint big:flex-wrap">
                      <ShotThumb shot={r.shot} status={{ analysis_status: r.status, mode: r.shot?.payload.mode ?? "video" }} />
                      <span className="min-w-0 flex-1 big:basis-full">
                        <span className="block truncate font-semibold big:line-clamp-3 big:whitespace-normal">{r.title}</span>
                        <span className="mt-0.5 line-clamp-2 text-fg-muted big:line-clamp-none">{r.words}</span>
                      </span>
                      <Chevron size={20} className="shrink-0 text-fg-subtle big:hidden" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <div className="mt-8">
            <HowRight shots={shots} />
          </div>
          {clears && (
            <p className="mt-6 text-sm text-fg-muted">
              Safari clears these after 7 days without a visit. Save a report to your account{clears === "phone" ? ", or use Aline from your Home Screen," : ""} to keep it.
            </p>
          )}
        </>
      )}
    </div>
  );
}
