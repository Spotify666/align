"use client";
// Recording a reference player's permission (site admins only; the database refuses anyone
// else). A permission says what may be used (numbers, pictures), where (comparisons, the PDF)
// and until when, and names the signed agreement. Without a signed agreement the reference is
// saved as waiting and shown to no one. Withdrawing one hides it for everyone at once.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { signatureOf, type ShotSignature } from "@/engine/signature";
import { addReference, isSiteAdmin, listManagedReferences, withdrawReference, type ManagedReference } from "@/lib/cloud";
import { ownTitle, SHOT_NAME, shotOf } from "@/lib/shot-words";
import { listAnalyses, type StoredAnalysis } from "@/lib/store";
import { AskFirst } from "../common/ask-first";
import { Pills } from "../common/pills";
import { Chevron } from "../icons";

type Use = "compare" | "show_numbers" | "show_pictures" | "pdf";
const USES: Array<{ id: Use; group: "What" | "Where"; label: string; note?: string }> = [
  { id: "show_numbers", group: "What", label: "Its numbers (the line, timing, shape)" },
  { id: "show_pictures", group: "What", label: "Its pictures", note: "No pictures are stored yet: this only records the permission." },
  { id: "compare", group: "Where", label: "In comparisons in the app", note: "Needed for it to appear at all." },
  { id: "pdf", group: "Where", label: "In the PDF" },
];

const KINDS = [
  { id: "licensed_athlete", label: "A player" },
  { id: "coach_model", label: "A coach's model" },
] as const;
const HANDS = [
  { id: "right", label: "Right-handed" },
  { id: "left", label: "Left-handed" },
] as const;
const SIGNED = [
  { id: "no", label: "Not signed yet" },
  { id: "yes", label: "Signed" },
] as const;

const VIEW = (s: ShotSignature) => (s.axis === "sideways" ? "from either end" : s.axis === "forward" ? "from the side" : "camera position not known");

export function ManageReferences() {
  const [admin, setAdmin] = useState<boolean | null>(null);
  const [rows, setRows] = useState<ManagedReference[] | null>(null);
  const [shots, setShots] = useState<Array<{ a: StoredAnalysis; sig: ShotSignature }>>([]);

  const reload = () =>
    listManagedReferences()
      .then(setRows)
      .catch(() => setRows([]));

  useEffect(() => {
    let alive = true;
    isSiteAdmin().then((ok) => {
      if (!alive) return;
      setAdmin(ok);
      if (ok) reload();
    });
    listAnalyses()
      .then((all) => alive && setShots(all.flatMap((a) => {
        const sig = signatureOf(a.payload, null);
        return sig ? [{ a, sig }] : [];
      })))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  if (admin === null) return <Shell><p className="text-fg-muted">Checking your account…</p></Shell>;
  if (!admin)
    return (
      <Shell>
        <p>Only a site admin can do this. Sign in with the admin account.</p>
        <Link href="/signin?next=/library/manage" className="btn btn-primary btn-lg mt-6">Sign in</Link>
      </Shell>
    );

  return (
    <Shell>
      <NewReferenceForm shots={shots} onSaved={reload} />
      <section aria-labelledby="recorded-h" className="mt-14">
        <h2 id="recorded-h" className="display text-2xl sm:text-3xl">Recorded</h2>
        {rows === null || rows.length === 0 ? (
          <p className="mt-2 text-fg-muted">{rows === null ? "Reading them…" : "None yet."}</p>
        ) : (
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {rows.map((r) => (
              <RecordedRow key={r.id} r={r} onChange={reload} />
            ))}
          </ul>
        )}
      </section>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl px-4 pb-14 pt-2 sm:px-6 sm:pt-6">
      <Link href="/library" className="-ml-1 inline-flex min-h-12 items-center gap-1 pr-3 text-fg-muted hover:text-fg">
        <Chevron size={18} className="rotate-180" /> Reference library
      </Link>
      <h1 className="display mt-2 text-[2.2rem] sm:text-5xl">Record a permission</h1>
      <p className="mb-8 mt-2 text-lg leading-snug text-fg-muted">A player appears in the library only once their agreement is signed.</p>
      {children}
    </div>
  );
}

function NewReferenceForm({ shots, onSaved }: { shots: Array<{ a: StoredAnalysis; sig: ShotSignature }>; onSaved: () => void }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"licensed_athlete" | "coach_model">("licensed_athlete");
  const [hand, setHand] = useState<"right" | "left">("right");
  const [shotId, setShotId] = useState("");
  const [source, setSource] = useState("");
  const [uses, setUses] = useState<Set<Use>>(new Set(["compare", "show_numbers"]));
  const [endless, setEndless] = useState(false);
  const [until, setUntil] = useState("");
  const [signed, setSigned] = useState(false);
  const [licence, setLicence] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const picked = useMemo(() => shots.find((s) => s.a.id === shotId), [shots, shotId]);

  const problem =
    !name.trim()
      ? "Name the player."
      : !picked
        ? "Choose the shot: analyse the player's clip in Aline first, then pick it here."
        : source.trim().length < 3
          ? "Say where the recording came from."
          : !uses.has("compare")
            ? "Without comparisons in the app it can't appear anywhere."
            : !endless && !until
              ? "Say until when, or that it has no end date."
              : signed && !licence.trim()
                ? "Name the signed agreement (date and reference)."
                : null;

  const toggle = (u: Use) => setUses((s) => {
    const n = new Set(s);
    if (n.has(u)) n.delete(u);
    else n.add(u);
    return n;
  });

  return (
    <form
      className="space-y-7"
      aria-labelledby="new-h"
      onSubmit={async (e) => {
        e.preventDefault();
        if (problem || !picked) return setMsg({ ok: false, text: problem ?? "" });
        setBusy(true);
        setMsg(null);
        try {
          await addReference({
            name,
            kind,
            handedness: hand,
            signature: picked.sig,
            engineVersion: picked.a.payload.versions.engine,
            source,
            uses: [...uses],
            expires: endless ? null : new Date(`${until}T23:59:59`).toISOString(),
            licence: licence || null,
            signed,
          });
          setMsg({ ok: true, text: signed ? `${name.trim()} is in the library now.` : `${name.trim()} is saved and waiting for the signed permission. No one sees it yet.` });
          setName("");
          setSource("");
          setLicence("");
          onSaved();
        } catch (err) {
          setMsg({ ok: false, text: err instanceof Error ? err.message : "Couldn't save it." });
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2 id="new-h" className="sr-only">A new reference</h2>

      <Field label="Player's name" id="ref-name">
        <input id="ref-name" className="field w-full" maxLength={60} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Pills label="Who they are" options={KINDS} value={kind} onChange={setKind} />
      <Pills label="Batting hand" options={HANDS} value={hand} onChange={setHand} />
      <Field label="The shot" id="ref-shot" note="Check their clip in Aline on this device first. Its numbers are shared, never the video.">
        <select id="ref-shot" className="field w-full" value={shotId} onChange={(e) => setShotId(e.target.value)}>
          <option value="">Choose a confirmed front-foot defence</option>
          {shots.map(({ a, sig }) => (
            <option key={a.id} value={a.id}>
              {ownTitle(a) ?? SHOT_NAME[shotOf(a)]}, {new Date(a.recordedAt).toLocaleDateString()}, {VIEW(sig)}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Where the recording came from" id="ref-source" note="For example: filmed by the player's academy for Aline, 2026.">
        <input id="ref-source" className="field w-full" maxLength={300} value={source} onChange={(e) => setSource(e.target.value)} />
      </Field>

      {(["What", "Where"] as const).map((g) => (
        <fieldset key={g}>
          <legend className="mb-1 text-sm font-semibold">{g === "What" ? "What may be used" : "Where"}</legend>
          {USES.filter((u) => u.group === g).map((u) => (
            <Tick key={u.id} on={uses.has(u.id)} onChange={() => toggle(u.id)} label={u.label} note={u.note} />
          ))}
        </fieldset>
      ))}

      <div>
        <Field label="Until" id="ref-until">
          <input id="ref-until" type="date" className="field w-full" disabled={endless} value={endless ? "" : until} onChange={(e) => setUntil(e.target.value)} />
        </Field>
        <Tick on={endless} onChange={() => setEndless(!endless)} label="No end date" />
      </div>

      <Pills label="The agreement" options={SIGNED} value={signed ? "yes" : "no"} onChange={(v) => setSigned(v === "yes")} />
      {signed && (
        <Field label="The signed agreement" id="ref-licence" note="Its date and reference, so it can be found again.">
          <input id="ref-licence" className="field w-full" maxLength={120} value={licence} onChange={(e) => setLicence(e.target.value)} />
        </Field>
      )}

      <div>
        <button className="btn btn-primary btn-lg w-full sm:w-auto" disabled={busy || !!problem}>
          {busy ? "Saving…" : signed ? "Add to the library" : "Save until it is signed"}
        </button>
        <p role="status" className={`mt-3 ${msg ? (msg.ok ? "text-ok" : "text-bad") : "text-fg-muted"}`}>{msg?.text ?? problem}</p>
      </div>
    </form>
  );
}

function Tick({ on, onChange, label, note }: { on: boolean; onChange: () => void; label: string; note?: string }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-start gap-3 py-2.5">
      <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--brand)]" checked={on} onChange={onChange} />
      <span>
        {label}
        {note && <span className="block text-sm text-fg-muted">{note}</span>}
      </span>
    </label>
  );
}

function Field({ label, id, note, children }: { label: string; id: string; note?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{label}</label>
      {children}
      {note && <p className="mt-1.5 text-sm text-fg-muted">{note}</p>}
    </div>
  );
}

const USE_WORDS: Record<string, string> = { compare: "comparisons", show_numbers: "numbers", show_pictures: "pictures", pdf: "the PDF" };

function RecordedRow({ r, onChange }: { r: ManagedReference; onChange: () => void }) {
  // Read once, when the row appears.
  const [expired] = useState(() => !!r.rights_expires_at && new Date(r.rights_expires_at) < new Date());
  const state = r.rights_status === "revoked" ? "Withdrawn" : r.rights_status === "pending" ? "Not signed yet" : expired ? "Ended" : "In the library";
  return (
    <li className="py-4">
      <p className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="font-semibold">{r.reference_athletes?.display_name ?? "Reference"}</span>
        <span className="text-sm text-fg-muted">{state}</span>
      </p>
      <p className="mt-1 text-fg-muted">
        For {r.permitted_use.map((u) => USE_WORDS[u] ?? u).join(", ") || "nothing"}, {r.rights_expires_at ? `until ${new Date(r.rights_expires_at).toLocaleDateString()}` : "with no end date"}.
      </p>
      <p className="text-sm text-fg-muted">
        {r.source}
        {r.licence_ref ? `. Agreement: ${r.licence_ref}` : ""}
      </p>
      {r.rights_status !== "revoked" && (
        <div className="mt-3">
          <AskFirst
            label="Withdraw"
            question="It disappears from the library for everyone at once."
            yes="Withdraw it"
            busy="Withdrawing…"
            failed="It couldn't be withdrawn. Nothing has changed: check the connection and try again."
            onYes={async () => {
              await withdrawReference(r.id);
              onChange();
            }}
          />
        </div>
      )}
    </li>
  );
}
