"use client";
// The report in words: every sentence rests on the stored result (engine/report.ts checks it).
// Where the site has a writer switched on, it can be put another way for a player, a coach or a
// parent; the same check runs on what comes back, and the standard one stays when it fails.

import { useEffect, useMemo, useState } from "react";
import { templateReport, type Report } from "@/engine/report";
import type { AnalysisPayload } from "@/engine/types";

type Audience = "player" | "coach" | "parent";

export function WrittenReport({ p, stored, narrative }: { p: AnalysisPayload; /** The result as saved: what the service checks its writing against. */ stored: AnalysisPayload; narrative?: Report }) {
  const [writer, setWriter] = useState(false);
  const [rewritten, setRewritten] = useState<Report | null>(null);
  const [state, setState] = useState<"idle" | "writing" | "kept" | "busy">("idle");
  const report = useMemo(() => rewritten ?? narrative ?? templateReport(p), [rewritten, narrative, p]);

  useEffect(() => {
    let alive = true;
    fetch("/api/report")
      .then((r) => (r.ok ? (r.json() as Promise<{ configured: boolean }>) : null))
      .then((j) => alive && setWriter(!!j?.configured))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const ask = async (audience: Audience) => {
    setState("writing");
    try {
      const r = await fetch("/api/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ payload: stored, audience }) });
      if (!r.ok) throw new Error(String(r.status));
      const j = (await r.json()) as { report: Report; fellBackToTemplate: boolean };
      if (!j.fellBackToTemplate) setRewritten(j.report);
      setState(j.fellBackToTemplate ? "kept" : "idle");
    } catch {
      setState("busy");
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      {writer && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {(["player", "coach", "parent"] as const).map((a) => (
              <button key={a} type="button" className="btn btn-ghost" disabled={state === "writing"} onClick={() => ask(a)}>
                For a {a}
              </button>
            ))}
          </div>
          <p role="status" className="text-sm text-fg-muted">
            {state === "writing" && "Writing it…"}
            {state === "kept" && "The new version didn't match what was seen, so this one stays."}
            {state === "busy" && "It can't be rewritten right now. This one stays."}
          </p>
        </div>
      )}
      {report.sections.map((s) => (
        <section key={s.heading}>
          <h4 className="font-semibold">{s.heading}</h4>
          <ul className="mt-1.5 space-y-1.5 text-fg-muted">
            {s.sentences.map((x, i) => (
              <li key={i}>{x.text}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
