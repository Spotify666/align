"use client";
// Profile: how the batter stands and the words their reports use, kept on this device; then the
// account (what is shared, the coach) and the data (take it, delete it). Everything beyond the
// first three choices waits behind a row.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { decodeTracks } from "@/engine/tracks-codec";
import { accountData, currentUser, latestConsent, meetProfile, sendProfile, setConsent } from "@/lib/cloud";
import { listCoaches, unlinkCoach, type CoachLink } from "@/lib/coach";
import { historyWords, type HistoryEntry } from "@/lib/history-words";
import { listModels } from "@/lib/pose-models";
import { saveFile } from "@/lib/share";
import { BODY_MEASUREMENTS, deleteEverything, forgetAccount, getTracks, isMinor, listAnalyses, loadProfile, NO_MEASUREMENTS, saveProfile, type LocalProfile } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";
import { LevelChoice } from "../capture/analysis-options";
import { AgeChoice, HandChoice } from "../capture/before-first";
import { AskFirst } from "../common/ask-first";
import { Fold } from "../common/fold";
import { Download, Trash } from "../icons";

const CONSENTS: Array<{ kind: string; label: string; help: string }> = [
  { kind: "cloud_storage", label: "Save reports to my account", help: "The report, its still pictures and the tracked points. Never the video." },
  { kind: "coach_sharing", label: "Share with my coaches", help: "Coaches you linked see your saved reports, add their view and set drills." },
  { kind: "guardian", label: "A parent or guardian agreed", help: "Needed to share with a coach while you are under 18. Untick it and coaches stop seeing your reports at once." },
  { kind: "model_training", label: "Help improve Aline", help: "We get body points without your name, not your video. Off unless you turn it on." },
];
const PLAYS = [
  { id: "beginner", label: "Just starting" },
  { id: "club", label: "Club" },
  { id: "academy", label: "Academy" },
  { id: "elite", label: "Elite" },
] as const;

const Labelled = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <label className="block">
    <span className="text-sm font-semibold">{label}</span>
    {hint && <span className="text-sm text-fg-subtle"> {hint}</span>}
    {children}
  </label>
);

export function ProfilePage() {
  const router = useRouter();
  const [p, setP] = useState<LocalProfile>(() => loadProfile());
  const [user, setUser] = useState<User | null>(null);
  const [consents, setConsents] = useState<Record<string, boolean>>({});
  const [kept, setKept] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [log, setLog] = useState<Array<HistoryEntry & { id: number; created_at: string }>>([]);
  const minor = isMinor(p.ageBand);
  const body = p.body ?? NO_MEASUREMENTS;
  const given = Object.values(body).filter((v) => v !== null).length;

  useEffect(() => {
    listAnalyses().then((all) => setKept(all.length)).catch(() => null);
    currentUser()
      .then(async (u) => {
        setUser(u);
        if (!u) return;
        await meetProfile(u.id).then(setP).catch(() => null);
        setConsents(Object.fromEntries(await Promise.all(CONSENTS.map(async (c) => [c.kind, await latestConsent(c.kind)] as const))));
        const { data } = await supabase().from("audit_log").select("id, actor_id, action, subject_type, subject_id, subject_owner, detail, created_at").order("created_at", { ascending: false }).limit(20);
        setLog(data ?? []);
      })
      .catch(() => null);
  }, []);

  const update = (patch: Partial<LocalProfile>) => {
    const next = { ...p, ...patch };
    setP(next);
    saveProfile(next);
    if (user) sendProfile(user.id, next, Object.keys(patch)).catch(() => null);
  };

  const [dataSaid, setDataSaid] = useState<string | null>(null);
  async function exportData() {
    const local = await Promise.all(
      (await listAnalyses()).map(async (a) => {
        const t = await getTracks(a.id);
        return { ...a, observation: t ? await decodeTracks(t) : null };
      }),
    );
    let cloud: Record<string, unknown> | null = null;
    if (user) {
      try {
        cloud = await accountData(user.id, local.map((a) => a.id));
      } catch {
        return setDataSaid("Your account couldn't be reached, so nothing was downloaded. Check your connection and try again.");
      }
    }
    setDataSaid(null);
    saveFile({
      name: `aline-my-data-${new Date().toISOString().slice(0, 10)}.json`,
      blob: new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), profile: p, local, models: listModels(), cloud }, null, 2)], { type: "application/json" }),
    });
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pb-14 pt-6 sm:px-6 sm:pt-10">
      <h1 className="display text-title sm:text-5xl">Profile</h1>

      <div className="mt-6 space-y-7">
        <HandChoice mine value={p.handedness} onChange={(handedness) => update({ handedness })} />
        <AgeChoice mine value={p.ageBand} onChange={(ageBand) => update({ ageBand })} />
        {p.ageBand !== "u13" && <LevelChoice value={p.level} onChange={(level) => update({ level })} />}
        {minor && <p className="border-l-2 border-warn pl-4">Under 18, a parent or guardian agrees before each check, and before a coach is linked.</p>}
      </div>

      <div className="mt-9 border-t border-line">
        <Fold as="h2" title="Name, height and body" hint={[p.displayName, p.heightCm ? `${p.heightCm} cm` : null].filter(Boolean).join(", ") || "All optional"}>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Labelled label="Name">
              <input className="field mt-1.5" value={p.displayName} maxLength={80} autoComplete="name" onChange={(e) => update({ displayName: e.target.value })} />
            </Labelled>
            <Labelled label="Height" hint="(cm)">
              <input className="field mt-1.5" type="number" inputMode="numeric" min={100} max={230} value={p.heightCm ?? ""} onChange={(e) => update({ heightCm: e.target.value ? Number(e.target.value) : null })} />
            </Labelled>
            <Labelled label="Where you play">
              <select className="field mt-1.5" value={p.skill ?? ""} onChange={(e) => update({ skill: (e.target.value || null) as LocalProfile["skill"] })}>
                <option value="">Not set</option>
                {PLAYS.map((x) => (
                  <option key={x.id} value={x.id}>{x.label}</option>
                ))}
              </select>
            </Labelled>
          </div>
          <div className="mt-6 border-t border-line">
            <Fold as="h3" title="Body measurements" hint={given ? `${given} of ${BODY_MEASUREMENTS.length} given` : "None given"}>
              <p className="text-fg-muted">They shape the figure in your own shot models. The analysis doesn&apos;t use them yet.</p>
              <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2">
                {BODY_MEASUREMENTS.map((m) => (
                  <Labelled key={m.id} label={m.label} hint="(cm)">
                    <input className="field mt-1.5" type="number" inputMode="numeric" min={m.min} max={m.max} value={body[m.id] ?? ""} onChange={(e) => update({ body: { ...body, [m.id]: e.target.value ? Number(e.target.value) : null } })} />
                  </Labelled>
                ))}
              </div>
            </Fold>
          </div>
        </Fold>
      </div>

      <section className="mt-12" aria-labelledby="account-h">
        <h2 id="account-h" className="display text-2xl sm:text-3xl">Account</h2>
        {user ? (
          <>
            <p className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
              <span className="min-w-0 break-words text-fg-muted">{user.email}</span>
              <button type="button" className="btn btn-ghost" onClick={async () => { await supabase().auth.signOut(); setUser(null); }}>Sign out</button>
            </p>
            <div className="mt-5 border-t border-line">
              <Fold as="h3" title="What you share" hint="Each one is yours to change">
                <ul className="space-y-4">
                  {CONSENTS.filter((c) => c.kind !== "guardian" || minor).map((c) => (
                    <li key={c.kind}>
                      <label className="flex min-h-12 cursor-pointer items-start gap-3">
                        <input
                          type="checkbox"
                          className="mt-0.5 h-6 w-6 shrink-0 accent-brand"
                          checked={!!consents[c.kind]}
                          onChange={async (e) => {
                            const granted = e.target.checked;
                            try {
                              await setConsent(c.kind, granted);
                              setConsents((x) => ({ ...x, [c.kind]: granted }));
                              setProblem(null);
                            } catch {
                              setProblem("That couldn't be saved. Check your connection and try again.");
                            }
                          }}
                        />
                        <span>
                          <span className="font-medium">{c.label}</span>
                          <span className="block text-sm text-fg-muted">{c.help}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
                {problem && <p role="alert" className="mt-4 text-bad">{problem}</p>}
              </Fold>
              <Fold as="h3" title="Your coach" hint="Link one with their code, or unlink">
                <LinkCoach userId={user.id} minor={minor} ageBand={p.ageBand} onLinked={() => setConsents((x) => ({ ...x, coach_sharing: true, ...(minor ? { guardian: true } : {}) }))} />
              </Fold>
              {log.length > 0 && (
                <Fold as="h3" title="History" hint="What was shared, changed or deleted">
                  <ul className="space-y-1.5 text-sm">
                    {log.map((a) => (
                      <li key={a.id} className="flex flex-wrap justify-between gap-x-4">
                        <span>{historyWords(a, user.id)}</span>
                        <span className="num text-fg-muted">{new Date(a.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</span>
                      </li>
                    ))}
                  </ul>
                </Fold>
              )}
            </div>
          </>
        ) : (
          <>
            <p className="mt-2 text-fg-muted">Only needed to keep reports on every device, or to share them with a coach.</p>
            <Link href="/signin?next=/profile" className="btn btn-ghost mt-4">Sign in</Link>
          </>
        )}
      </section>

      <section className="mt-12" aria-labelledby="data-h">
        <h2 id="data-h" className="display text-2xl sm:text-3xl">Your data</h2>
        <p className="mt-2 text-fg-muted">
          {kept === null ? "Kept on this device." : kept === 0 ? "Nothing is kept on this device yet." : `${kept} ${kept === 1 ? "report" : "reports"} on this device.`} No video is ever kept.{" "}
          <Link href="/privacy" className="inline-flex min-h-11 items-center text-fg underline underline-offset-4">Privacy</Link>
        </p>
        {dataSaid && <p role="status" className="mt-2 text-bad">{dataSaid}</p>}
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" className="btn btn-ghost" onClick={() => void exportData().catch(() => setDataSaid("This device's reports couldn't be read, so nothing was downloaded. Try again."))}>
            <Download size={16} /> Download my data
          </button>
          <AskFirst
            label={<><Trash size={16} /> Delete from this device</>}
            question="Delete every report, picture, tracked point and shot model on this device? It can't be undone."
            yes="Delete everything"
            busy="Deleting…"
            failed="Nothing was deleted: this device didn't allow it. Close Aline's other tabs and try again."
            onYes={async () => {
              await deleteEverything();
              location.reload();
            }}
          />
          {user && (
            <AskFirst
              label={<><Trash size={16} /> Delete my account</>}
              question="Delete your account and everything saved in it, for good? Your coaches lose it too."
              yes="Delete my account"
              busy="Deleting…"
              no="Keep my account"
              failed="Your account wasn't deleted. Check your connection and try again."
              onYes={async () => {
                const { error } = await supabase().functions.invoke("account-delete", { method: "POST" });
                if (error) throw error;
                // They stay on this phone, and no longer say they are saved in an account.
                await forgetAccount(user.id).catch(() => null);
                await supabase().auth.signOut({ scope: "local" });
                router.push("/");
              }}
            />
          )}
        </div>
      </section>
    </div>
  );
}

const LINK_PROBLEM: Record<string, string> = {
  guardian_consent_required: "A parent or guardian must agree before you link a coach.",
  "you cannot link to yourself": "That is your own code: a player enters it, not you.",
};

function LinkCoach({ userId, minor, ageBand, onLinked }: { userId: string; minor: boolean; ageBand: LocalProfile["ageBand"]; onLinked: () => void }) {
  const [code, setCode] = useState("");
  const [parent, setParent] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [coaches, setCoaches] = useState<CoachLink[]>([]);
  const list = useCallback(() => listCoaches(userId).then(setCoaches).catch(() => null), [userId]);
  useEffect(() => void list(), [list]);
  return (
    <>
    {coaches.length > 0 && (
      <ul className="mb-7 divide-y divide-line border-y border-line" aria-label="Coaches you are linked to">
        {coaches.map((c) => (
          <li key={c.coach_id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
            <span>Linked on {new Date(c.created_at).toLocaleDateString(undefined, { day: "numeric", month: "long" })}</span>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={async () => {
                try {
                  await unlinkCoach(userId, c.coach_id);
                  setSaid({ ok: true, text: "Unlinked. That coach no longer sees your shots." });
                } catch {
                  setSaid({ ok: false, text: "That couldn't be saved. Check your connection and try again." });
                }
                await list();
              }}
            >
              Unlink
            </button>
          </li>
        ))}
      </ul>
    )}
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setSaid(null);
        try {
          // Under 18: the database refuses the link until a parent or guardian's agreement is recorded,
          // and it must know the age before it checks.
          if (minor) {
            await supabase().from("profiles").upsert({ id: userId, age_band: ageBand, is_minor: true });
            await setConsent("guardian", true);
          }
          const { error } = await supabase().rpc("redeem_coach_invite", { invite_code: code.replace(/\s+/g, "").toLowerCase() });
          if (error) setSaid({ ok: false, text: LINK_PROBLEM[error.message] ?? "That code didn't work. Codes last 14 days: ask your coach for a new one." });
          else {
            onLinked();
            void list();
            setCode("");
            setSaid({ ok: true, text: "Linked. Your coach now sees the reports you save to your account." });
          }
        } catch {
          setSaid({ ok: false, text: "It couldn't be sent. Check your connection and try again." });
        } finally {
          setBusy(false);
        }
      }}
    >
      <Labelled label="Coach's code">
        <input className="field num mt-1.5" value={code} autoCapitalize="none" autoComplete="off" spellCheck={false} onChange={(e) => setCode(e.target.value)} />
      </Labelled>
      {minor && (
        <label className="flex min-h-12 cursor-pointer items-start gap-3">
          <input type="checkbox" className="mt-0.5 h-6 w-6 shrink-0 accent-brand" checked={parent} onChange={(e) => setParent(e.target.checked)} />
          <span>A parent or guardian agreed to me sharing my reports with this coach.</span>
        </label>
      )}
      <button className="btn btn-primary" disabled={busy || !code.trim() || (minor && !parent)}>{busy ? "Linking…" : "Link coach"}</button>
      {said && <p role={said.ok ? "status" : "alert"} className={said.ok ? "text-ok" : "text-bad"}>{said.text}</p>}
    </form>
    </>
  );
}
