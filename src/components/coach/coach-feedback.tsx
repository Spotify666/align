"use client";
// What a player's coaches said about one of their shots, and the drill they set: the first row
// of the player's report, with the main point already on it. It is the coach's own view, and
// Aline's result stays as it is. The player can mark a drill done; nothing else is theirs to change.

import { useCallback, useEffect, useState } from "react";
import { currentUser } from "@/lib/cloud";
import { listAssessments, listAssignments, setAssignmentStatus, type Assessment, type Assignment } from "@/lib/coach";
import { FOCUS_AREAS } from "@/lib/store";
import { Fold } from "../common/fold";

const AGREES = { agree: "agrees with Aline's result", disagree: "disagrees with Aline's result", unsure: "isn't sure about Aline's result" } as const;
const focusLabel = (f: string | null) => (f ? FOCUS_AREAS.find((a) => a.id === f)?.label ?? f : null);

export function CoachFeedback({ analysisId }: { analysisId: string }) {
  const [me, setMe] = useState<string | null>(null);
  const [views, setViews] = useState<Assessment[]>([]);
  const [tasks, setTasks] = useState<Assignment[]>([]);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([listAssessments({ analysisId }), listAssignments({ analysisId })]);
    setViews(a);
    setTasks(b);
  }, [analysisId]);

  useEffect(() => {
    let alive = true;
    currentUser()
      .then((u) => {
        if (!alive) return;
        setMe(u?.id ?? null);
        if (u) return load();
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [load]);

  // Only the player's own view of their coaches' words; a coach answers from their own page.
  const forMe = views.filter((v) => v.coach_id !== me);
  const mine = tasks.filter((t) => t.player_id === me && t.status !== "cancelled");
  if (!me || (!forMe.length && !mine.length)) return null;

  const focus = focusLabel(forMe.find((v) => v.focus)?.focus ?? mine.find((t) => t.focus)?.focus ?? null);
  const todo = mine.find((t) => t.status === "open" && t.drill)?.drill;
  return (
    <Fold as="h2" title={<span className="text-lg">From your coach</span>} hint={todo ? `To do: ${todo}` : focus ? `Work on: ${focus.toLowerCase()}` : "Their view of this shot"}>
      <div className="max-w-2xl space-y-5">
        {forMe.map((v) => (
          <div key={v.id} className="space-y-2">
            {v.notes && <p className="whitespace-pre-line text-lg">{v.notes}</p>}
            {v.focus && <p>Work on: {focusLabel(v.focus)?.toLowerCase()}.</p>}
            {v.agrees && <p className="text-fg-muted">Your coach {AGREES[v.agrees]}.</p>}
          </div>
        ))}
        {mine.length > 0 && (
          <ul className="divide-y divide-line border-y border-line">
            {mine.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4">
                <span className="min-w-0 flex-1 basis-48">
                  <span className="block font-medium">{t.drill || focusLabel(t.focus) || "To work on"}</span>
                  {t.retest_by && <span className="block text-sm text-fg-muted">Check again by {new Date(t.retest_by).toLocaleDateString(undefined, { day: "numeric", month: "long" })}</span>}
                </span>
                <button
                  type="button"
                  className={`btn ${t.status === "done" ? "btn-ghost" : "btn-primary"}`}
                  aria-pressed={t.status === "done"}
                  onClick={async () => {
                    setFailed(false);
                    try {
                      await setAssignmentStatus(t.id, t.status === "done" ? "open" : "done");
                      await load();
                    } catch {
                      setFailed(true);
                    }
                  }}
                >
                  {t.status === "done" ? "Done" : "Mark done"}
                </button>
              </li>
            ))}
          </ul>
        )}
        {failed && <p role="alert" className="text-bad">That wasn&apos;t saved. Check your connection and try again.</p>}
      </div>
    </Fold>
  );
}
