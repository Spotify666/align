"use client";
// The coach's page: the shots players shared, one at a time (not yet reviewed first, then the
// least clear recordings), with one form to answer each: do you agree, what to work on, a
// drill. Squads, invites, what was set and the history sit in closed rows below. A coach's
// words never change Aline's result, and the database decides what a coach may see and do.

import type { User } from "@supabase/supabase-js";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { FocusArea } from "@/engine/category";
import type { TargetShot } from "@/engine/types";
import { currentUser } from "@/lib/cloud";
import {
  addAssignment, addToSquad, createSquad, exportCsv, listAssessments, listAssignments, listHistory, listQueue, listShots, listSquads,
  QUEUE_HOLDS, queueOrder, removeFromSquad, saveAssessment, setAssignmentStatus,
  type Agreement, type Assessment, type Assignment, type HistoryRow, type QueueItem, type Squad,
} from "@/lib/coach";
import { copyText, saveFile, shareOrCopy } from "@/lib/share";
import { SHOT_NAME } from "@/lib/shot-words";
import { FOCUS_AREAS } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";
import { Fold } from "../common/fold";
import { PageLoading } from "../common/page-loading";
import { Pills } from "../common/pills";
import { STATUS_META } from "../report/status";

type Player = { id: string; name: string };
type Invite = { code: string; expires_at: string };

const AGREE: ReadonlyArray<{ id: Agreement; label: string }> = [
  { id: "agree", label: "Yes" },
  { id: "disagree", label: "No" },
  { id: "unsure", label: "Not sure" },
];
const RESULT: Record<QueueItem["status"], string> = { valid: "confirmed", invalid_for_requested_analysis: "another shot was played", uncertain_shot: "not confirmed", capture_failed: "couldn't be read" };
const NOT_SAVED = "That wasn't saved. Check your connection and try again.";
const focusLabel = (f: FocusArea | null) => (f ? FOCUS_AREAS.find((a) => a.id === f)?.label ?? f : "");
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
const shotName = (q: QueueItem) => SHOT_NAME[q.requested_shot as TargetShot] ?? "Shot";

export function CoachPage() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [loaded, setLoaded] = useState(false);
  const [codes, setCodes] = useState<Invite[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [squads, setSquads] = useState<Squad[]>([]);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [squad, setSquad] = useState<string>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = async (u: User) => {
    try {
      const sb = supabase();
      const [inv, links] = await Promise.all([
        sb.from("coach_invites").select("code, expires_at").gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }),
        sb.from("coach_links").select("player_id, status").eq("coach_id", u.id),
      ]);
      if (inv.error ?? links.error) throw inv.error ?? links.error;
      setCodes(inv.data ?? []);
      const ids = (links.data ?? []).filter((l) => l.status === "active").map((l) => l.player_id as string);
      const { data: profs } = ids.length ? await sb.from("profiles").select("id, display_name").in("id", ids) : { data: [] };
      setPlayers(ids.map((id, i) => ({ id, name: profs?.find((p) => p.id === id)?.display_name || `Player ${i + 1}` })));
      const [sq, q, as, ag, hi] = await Promise.all([listSquads(), listQueue(ids), listAssessments({ coachId: u.id }), listAssignments({ coachId: u.id }), listHistory()]);
      setSquads(sq);
      setQueue(q);
      setAssessments(as);
      setAssignments(ag);
      setHistory(hi);
      setProblem(null);
      return as;
    } catch {
      setProblem("Your players' shots couldn't be loaded. Check your connection.");
    } finally {
      setLoaded(true);
    }
  };

  useEffect(() => {
    currentUser().then(async (u) => {
      setUser(u);
      if (!u) return;
      const answered = await load(u);
      // Back from a player's report: that shot's own row, open to be answered.
      const id = new URLSearchParams(window.location.search).get("shot");
      if (!id) return;
      setOpen(id);
      setShowDone(!!answered?.some((a) => a.analysis_id === id && a.reviewed_at));
      requestAnimationFrame(() => document.getElementById(`shot-${id}`)?.scrollIntoView({ block: "start" }));
    });
  }, []);

  const reviewed = useMemo(() => new Set(assessments.filter((a) => a.reviewed_at).map((a) => a.analysis_id)), [assessments]);
  const nameOf = useMemo(() => new Map(players.map((p) => [p.id, p.name])), [players]);
  const shown = useMemo(() => {
    const members = squad === "all" ? null : new Set(squads.find((s) => s.id === squad)?.members ?? []);
    return queueOrder(queue.filter((q) => !members || members.has(q.owner_id)), reviewed);
  }, [queue, reviewed, squad, squads]);

  if (user === undefined || (user && !loaded)) return <PageLoading what={user ? "Getting your players' shots…" : "Checking who is signed in…"} />;
  if (!user) return <SignedOut />;

  const waiting = shown.filter((q) => !reviewed.has(q.id));
  const done = shown.filter((q) => reviewed.has(q.id));
  const set = assignments.filter((a) => a.status === "open");
  const row = (q: QueueItem) => {
    const m = STATUS_META[q.status];
    const player = nameOf.get(q.owner_id) ?? "Player";
    return (
      <Fold
        key={q.id}
        id={`shot-${q.id}`}
        as="h3"
        open={open === q.id}
        onToggle={(o) => setOpen((was) => (o ? q.id : was === q.id ? null : was))}
        title={<>{player}<span className="font-normal text-fg-muted">, {day(q.recorded_at)}</span></>}
        hint={<span className="flex items-center gap-2"><m.Icon size={16} aria-hidden className={`shrink-0 ${m.tone}`} />{shotName(q)}, {RESULT[q.status]}{q.capture_confidence < 0.5 ? ". Hard to see" : ""}</span>}
      >
        {open === q.id && (
          <Answer
            q={q}
            player={player}
            was={assessments.find((a) => a.analysis_id === q.id) ?? null}
            coachId={user.id}
            onSent={() => {
              setOpen(null);
              setSaid(`Sent. ${player} sees it with their report.`);
              load(user);
            }}
          />
        )}
      </Fold>
    );
  };

  return (
    <div className="mx-auto max-w-3xl px-4 pb-14 pt-6 sm:px-6 sm:pt-10">
      <h1 className="display text-title sm:text-5xl">Your players</h1>
      {problem && (
        <p role="alert" className="mt-4 text-bad">
          {problem} <button type="button" className="min-h-11 font-medium underline underline-offset-4" onClick={() => load(user)}>Try again</button>
        </p>
      )}

      {!players.length ? (
        <div className="mt-3">
          <p className="text-lg text-fg-muted">Send a player a code. Once they type it into their profile, the shots they save appear here.</p>
          <div className="mt-7"><Invites codes={codes} coachId={user.id} onNew={(c) => setCodes((was) => [c, ...was])} /></div>
        </div>
      ) : (
        <>
          <p className="mt-3 text-lg text-fg-muted" role="status">{said ?? (waiting.length ? `${waiting.length === 1 ? "One shot" : `${waiting.length} shots`} to look at.` : "Nothing waiting for you.")}</p>
          {squads.length > 0 && (
            <div className="mt-6 wrap-anywhere"><Pills label="Show" labelHidden columns={Math.min(3, squads.length + 1)} options={[{ id: "all", label: "Everyone" }, ...squads.map((s) => ({ id: s.id, label: s.name }))]} value={squad} onChange={setSquad} /></div>
          )}
          {waiting.length > 0 && (
            <section aria-label="To review" className="mt-7">
              <div className="border-t border-line">{waiting.map(row)}</div>
            </section>
          )}
          {queue.length === QUEUE_HOLDS && <p className="mt-3 text-sm text-fg-subtle">Your players&apos; latest {QUEUE_HOLDS} shots are listed here.</p>}
          {!shown.length && <p className="mt-6 text-fg-muted">No shots yet. A shot appears here when a player saves it to their account.</p>}

          <div className="mt-11 border-t border-line">
            {done.length > 0 && (
              <Fold as="h2" title="Reviewed" hint={done.length === 1 ? "1 shot" : `${done.length} shots`} open={showDone} onToggle={setShowDone}>
                <div className="border-t border-line">{done.map(row)}</div>
              </Fold>
            )}
            <Fold as="h2" title="Drills you've set" hint={set.length ? `${set.length} still to do` : "None waiting"}>
              {!assignments.length ? (
                <p className="text-fg-muted">Add a drill when you answer a shot, and it is listed here until the player marks it done.</p>
              ) : (
                <ul className="divide-y divide-line border-y border-line">
                  {[...set, ...assignments.filter((a) => a.status !== "open")].map((a) => (
                    <li key={a.id} className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 py-3">
                      <span className="min-w-0 flex-1 basis-48">
                        <span className="block font-medium">{a.drill || focusLabel(a.focus) || "To work on"}</span>
                        <span className="block text-sm text-fg-muted">{nameOf.get(a.player_id) ?? "Player"}{a.retest_by ? `, check again by ${day(a.retest_by)}` : ""}</span>
                      </span>
                      {a.status === "open" ? (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={async () => {
                            await setAssignmentStatus(a.id, "cancelled").catch(() => setProblem(NOT_SAVED));
                            load(user);
                          }}
                        >
                          Call it off
                        </button>
                      ) : (
                        <span className={a.status === "done" ? "text-ok" : "text-fg-subtle"}>{a.status === "done" ? "Done" : "Called off"}</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Fold>
            <Fold as="h2" title="Squads" hint={squads.length ? squads.map((s) => s.name).join(", ") : "Look at one group at a time"}>
              <Squads squads={squads} players={players} onChange={() => load(user)} />
            </Fold>
            <Fold as="h2" title="Invite a player" hint="Send them a code">
              <Invites codes={codes} coachId={user.id} onNew={(c) => setCodes((was) => [c, ...was])} />
            </Fold>
            <Fold as="h2" title="History" hint="What you did, as your players see it too">
              {!history.length ? (
                <p className="text-fg-muted">Nothing yet.</p>
              ) : (
                <ul className="divide-y divide-line border-y border-line">
                  {history.map((h) => (
                    <li key={h.id} className="py-3">
                      <span className="block">{historyWords(h)}{h.subject_owner && nameOf.get(h.subject_owner) ? `, ${nameOf.get(h.subject_owner)}` : ""}</span>
                      <span className="block text-sm text-fg-subtle">{new Date(h.created_at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                className="btn btn-ghost mt-5"
                onClick={async () => {
                  // Every shot the file names, not only the latest ones listed above.
                  const shots = new Map(queue.map((q) => [q.id, q]));
                  const older = new Set([...assessments, ...assignments].flatMap((a) => (a.analysis_id && !shots.has(a.analysis_id) ? [a.analysis_id] : [])));
                  try {
                    for (const q of await listShots([...older])) shots.set(q.id, q);
                  } catch {
                    return setProblem("The spreadsheet couldn't be made. Check your connection.");
                  }
                  const csv = exportCsv({ players: nameOf, analyses: shots, assessments, assignments });
                  saveFile({ name: `aline-coach-${new Date().toISOString().slice(0, 10)}.csv`, blob: new Blob([csv], { type: "text/csv" }) });
                }}
              >
                Download as a spreadsheet
              </button>
            </Fold>
          </div>
        </>
      )}
    </div>
  );
}

function SignedOut() {
  return (
    <div className="mx-auto max-w-2xl px-4 pb-14 pt-6 sm:px-6 sm:pt-10">
      <h1 className="display text-title sm:text-5xl">For coaches</h1>
      <p className="mt-3 text-lg text-fg-muted">See the shots your players share, and tell them what to work on.</p>
      <ol className="mt-7 divide-y divide-line border-y border-line">
        {["Sign in and send your player a code.", "They type it into their profile. That is their yes to sharing.", "The shots they save appear here for you to answer."].map((t, i) => (
          <li key={t} className="flex gap-4 py-4"><span className="num w-5 shrink-0 font-semibold text-brand" aria-hidden>{i + 1}</span>{t}</li>
        ))}
      </ol>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/signin?next=/coach" className="btn btn-primary btn-lg">Sign in</Link>
        <Link href="/sample/valid_ffd" className="btn btn-ghost btn-lg">See a player&apos;s report</Link>
      </div>
    </div>
  );
}

function historyWords(h: HistoryRow): string {
  const verb = h.action === "insert" ? "added" : h.action === "delete" ? "removed" : h.action === "update" ? "changed" : h.action.replace(/_/g, " ");
  const what: Record<string, string> = { squads: "a squad", squad_members: "a player in a squad", coach_assessments: "your view of a shot", assignments: "a drill", coach_link: "a player's link" };
  const status = typeof h.detail?.status === "string" && h.subject_type === "assignments" && h.action === "update" ? `, now ${h.detail.status}` : "";
  return `${what[h.subject_type] ?? h.subject_type} ${verb}${status}`.replace(/^./, (c) => c.toUpperCase());
}

interface Draft {
  agrees: Agreement | null;
  focus: FocusArea | "";
  notes: string;
  drill: string;
  again: string;
}
// What is half written stays while the app is open: a coach opens the report and comes back to it.
const drafts = new Map<string, Draft>();

/** The coach's answer to one shot: one form, one button. A drill or a date makes it something to do. */
function Answer({ q, player, was, coachId, onSent }: { q: QueueItem; player: string; was: Assessment | null; coachId: string; onSent: () => void }) {
  const [draft, setDraft] = useState<Draft>(() => drafts.get(q.id) ?? { agrees: was?.agrees ?? null, focus: was?.focus ?? "", notes: was?.notes ?? "", drill: "", again: "" });
  const { agrees, focus, notes, drill, again } = draft;
  const write = (patch: Partial<Draft>) => {
    const next = { ...draft, ...patch };
    drafts.set(q.id, next);
    setDraft(next);
  };
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  return (
    <form
      className="space-y-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr(false);
        try {
          await saveAssessment({ analysis_id: q.id, coach_id: coachId, agrees, focus: focus || null, notes, reviewed: true });
          if (drill.trim() || again) await addAssignment({ player_id: q.owner_id, analysis_id: q.id, focus: focus || null, drill, retest_by: again || null, note: "" });
          drafts.delete(q.id);
          onSent();
        } catch {
          setErr(true);
          setBusy(false);
        }
      }}
    >
      <Link href={`/report/${q.id}`} className="btn btn-ghost">Open the report</Link>
      <Pills label="Do you agree with Aline?" options={AGREE} value={agrees} onChange={(v) => write({ agrees: v })} />
      <label className="block">
        <span className="text-sm font-semibold">Main thing to work on</span>
        <select className="field mt-1.5" value={focus} onChange={(e) => write({ focus: e.target.value as FocusArea | "" })}>
          <option value="">Choose one</option>
          {FOCUS_AREAS.filter((a) => a.id !== "reference").map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="text-sm font-semibold">Your words for {player}</span>
        <textarea className="field mt-1.5 min-h-24" maxLength={2000} value={notes} onChange={(e) => write({ notes: e.target.value })} />
      </label>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-semibold">A drill</span> <span className="text-sm text-fg-subtle">(optional)</span>
          <input className="field mt-1.5" maxLength={120} value={drill} onChange={(e) => write({ drill: e.target.value })} placeholder="Mirror drill, 3 sets of 10" />
        </label>
        <label className="block">
          <span className="text-sm font-semibold">Check again by</span> <span className="text-sm text-fg-subtle">(optional)</span>
          <input type="date" className="field mt-1.5" value={again} onChange={(e) => write({ again: e.target.value })} />
        </label>
      </div>
      <button className="btn btn-primary btn-lg whitespace-normal wrap-anywhere" disabled={busy}>{busy ? "Sending…" : `Send to ${player}`}</button>
      <p className="text-sm text-fg-subtle">Aline&apos;s own result stays as it is.</p>
      {err && <p role="alert" className="text-bad">{NOT_SAVED}</p>}
    </form>
  );
}

function Invites({ codes, coachId, onNew }: { codes: Invite[]; coachId: string; onNew: (c: Invite) => void }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [err, setErr] = useState(false);
  const code = codes[0];
  const make = async () => {
    setBusy(true);
    setErr(false);
    setSaid(null);
    try {
      const sb = supabase();
      const role = await sb.from("profiles").upsert({ id: coachId, role: "coach" });
      if (role.error) throw role.error;
      const { data, error } = await sb.from("coach_invites").insert({ coach_id: coachId }).select("code, expires_at").single();
      if (error) throw error;
      onNew(data as Invite);
    } catch {
      setErr(true);
    } finally {
      setBusy(false);
    }
  };
  if (!code)
    return (
      <>
        <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={make}>{busy ? "Making a code…" : "Make a code"}</button>
        {err && <p role="alert" className="mt-3 text-bad">{NOT_SAVED}</p>}
      </>
    );
  return (
    <div>
      <p className="num select-all break-all text-3xl font-semibold tracking-wider">{code.code}</p>
      <p className="mt-1 text-sm text-fg-muted">Works until {day(code.expires_at)}, for as many players as you send it to.</p>
      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="button"
          className="btn btn-primary"
          onClick={async () => {
            const r = await shareOrCopy({ title: "Join me on Aline", text: `Share your shots with me on Aline. Open Profile, then Link a coach, and type this code: ${code.code}`, url: `${location.origin}/profile` });
            setSaid(r === "copied" ? "Copied, with how to use it. Paste it in a message." : r === "failed" ? "It couldn't be sent from here. Read the code out instead." : null);
          }}
        >
          Send to a player
        </button>
        <button type="button" className="btn btn-ghost" onClick={async () => setSaid((await copyText(code.code)) === "copied" ? "Code copied." : "It couldn't be copied. Press and hold the code instead.")}>Copy the code</button>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={make}>New code</button>
      </div>
      <p role="status" className="mt-3 min-h-6 text-sm text-fg-muted">{said}</p>
      {err && <p role="alert" className="text-bad">{NOT_SAVED}</p>}
    </div>
  );
}

function Squads({ squads, players, onChange }: { squads: Squad[]; players: Player[]; onChange: () => void }) {
  const [name, setName] = useState("");
  const [err, setErr] = useState(false);
  const act = async (f: () => Promise<void>) => {
    setErr(false);
    try {
      await f();
      onChange();
    } catch {
      setErr(true);
    }
  };
  return (
    <div className="space-y-7">
      {squads.map((s) => (
        <fieldset key={s.id} className="min-w-0">
          <legend className="mb-2 max-w-full font-semibold">{s.name}</legend>
          <div className="flex flex-wrap gap-2">
            {players.map((p) => {
              const inIt = s.members.includes(p.id);
              return (
                <label key={p.id} className={`pill max-w-full wrap-anywhere !px-5 ${inIt ? "pill-on" : ""}`}>
                  <input type="checkbox" className="sr-only" checked={inIt} onChange={() => act(() => (inIt ? removeFromSquad(s.id, p.id) : addToSquad(s.id, p.id)))} />
                  {p.name}
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) act(async () => { await createSquad(name); setName(""); });
        }}
      >
        <label className="min-w-0 flex-1 basis-48">
          <span className="text-sm font-semibold">New squad</span>
          <input className="field mt-1.5" maxLength={60} placeholder="Under 15s" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button className="btn btn-ghost" disabled={!name.trim()}>Add it</button>
      </form>
      {err && <p role="alert" className="text-bad">{NOT_SAVED}</p>}
    </div>
  );
}
