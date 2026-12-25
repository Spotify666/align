"use client";
// Notes a player and their coach leave each other on one shot: the last row of its report, there
// only when the two are linked or something has been written. Kept in a table of their own, beside
// Aline's result, which they never change. A coach can also say which shot they think it was,
// set a finding aside, or pick one of the report's drills.

import { useCallback, useEffect, useState } from "react";
import { SHOT_DISPLAY } from "@/engine/classify";
import { SHOT_CLASSES, type AnalysisPayload } from "@/engine/types";
import { currentUser } from "@/lib/cloud";
import { supabase } from "@/lib/supabase/client";
import { Fold } from "../common/fold";

type Row = { id: string; author_id: string; kind: string; frame: number | null; body: Record<string, string>; created_at: string };
const KINDS = [
  { id: "note", label: "A note", said: "" },
  { id: "shot_override", label: "Which shot I think it was", said: "The shot, in their view" },
  { id: "dismiss_finding", label: "A finding to set aside", said: "To set aside" },
  { id: "drill_assignment", label: "A drill to do", said: "A drill to do" },
] as const;

/** `ownerId` is the player's account when the shot came from one; without it the shot is the viewer's own. */
export function Annotations({ analysisId, payload, ownerId }: { analysisId: string; payload: AnalysisPayload; ownerId?: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [linked, setLinked] = useState(false);
  const [me, setMe] = useState<string | null>(null);
  const [kind, setKind] = useState<(typeof KINDS)[number]["id"]>("note");
  const [text, setText] = useState("");
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase().from("annotations").select("id, author_id, kind, frame, body, created_at").eq("analysis_id", analysisId).order("created_at");
    if (!error) setRows((data as Row[]) ?? []);
  }, [analysisId]);
  useEffect(() => {
    let alive = true;
    (async () => {
      const u = await currentUser();
      if (!u || !alive) return;
      const [, links] = await Promise.all([load(), supabase().from("coach_links").select("coach_id").eq("status", "active").limit(1)]);
      if (!alive) return;
      setLinked(!!links.data?.length);
      setMe(u.id);
    })().catch(() => {});
    return () => {
      alive = false;
    };
  }, [load]);

  if (!me || (!linked && !rows.length)) return null;
  const coaching = !!ownerId && ownerId !== me;
  const options =
    kind === "shot_override"
      ? SHOT_CLASSES.map((c) => ({ v: c, l: SHOT_DISPLAY[c] }))
      : kind === "dismiss_finding"
        ? [...payload.priorities, ...payload.strengths].map((f) => ({ v: f.metricId, l: f.title }))
        : kind === "drill_assignment"
          ? payload.drill_candidates.map((d) => ({ v: d.id, l: d.name }))
          : [];

  return (
    <Fold as="h2" title={<span className="text-lg">{coaching ? "Notes with your player" : "Notes with your coach"}</span>} hint={rows.length ? (rows.length === 1 ? "1 note" : `${rows.length} notes`) : "Write to each other about this shot"}>
      <div className="max-w-2xl space-y-6">
        {rows.length > 0 && (
          <ul className="divide-y divide-line border-y border-line">
            {rows.map((r) => {
              const said = KINDS.find((k) => k.id === r.kind)?.said;
              return (
                <li key={r.id} className="py-4">
                  <p className="text-sm text-fg-subtle">{r.author_id === me ? "You" : coaching ? "Your player" : "Your coach"}, {new Date(r.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</p>
                  {r.body.choiceLabel && <p className="font-medium">{said ? `${said}: ` : ""}{r.body.choiceLabel}</p>}
                  {r.body.text && <p className="whitespace-pre-line">{r.body.text}</p>}
                </li>
              );
            })}
          </ul>
        )}
        <form
          className="space-y-5"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setFailed(false);
            const label = options.find((o) => o.v === choice)?.l;
            const { error } = await supabase().from("annotations").insert({ analysis_id: analysisId, author_id: me, kind, body: { text, choice, choiceLabel: label ?? "" } }).then((r) => r, () => ({ error: true }));
            setBusy(false);
            if (error) return setFailed(true);
            setText("");
            setChoice("");
            load();
          }}
        >
          {coaching && (
            <label className="block">
              <span className="text-sm font-semibold">What kind?</span>
              <select className="field mt-1.5" value={kind} onChange={(e) => { setKind(e.target.value as typeof kind); setChoice(""); }}>
                {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
              </select>
            </label>
          )}
          {options.length > 0 && (
            <label className="block">
              <span className="text-sm font-semibold">Which one?</span>
              <select className="field mt-1.5" value={choice} onChange={(e) => setChoice(e.target.value)} required>
                <option value="">Choose one</option>
                {options.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
              </select>
            </label>
          )}
          <label className="block">
            <span className="text-sm font-semibold">Your note</span>
            <textarea className="field mt-1.5 min-h-24" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} required={kind === "note"} />
          </label>
          <button className="btn btn-primary" disabled={busy}>{busy ? "Sending…" : "Send"}</button>
          {failed && <p role="alert" className="text-bad">That wasn&apos;t sent. Check your connection and try again.</p>}
        </form>
      </div>
    </Fold>
  );
}
