"use client";
// How close this shot is to others: the textbook model, international batters' line, the
// player's own earlier shots, and shots other players chose to share. Match % compares the
// measures both shots have, each difference sized against its coaching range (see
// src/engine/signature.ts); 100% = the same on every one of them.

import { Fold } from "@/components/common/fold";
import { Hold } from "@/components/common/hold";
import { Chevron } from "@/components/icons";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { AnalysisPayload, Metric } from "@/engine/types";
import { signatureOf, type ShotSignature } from "@/engine/signature";
import { similarity, usualSignature, SIMILARITY_DOMAINS, type Similarity } from "@/engine/similarity";
import { friendlyValue } from "@/engine/summary";
import { METRICS } from "@/engine/registry";
import { FRONTAL_METRICS } from "@/engine/frontal";
import { builtInReferences, libraryProvenance, likeness, PROVENANCE, type Reference } from "@/lib/compare";
import { currentUser, listLibraryShots, listShotProfiles, shareShotProfile, unshareShotProfile, type SharedProfile } from "@/lib/cloud";
import { getAnalysis, listAnalyses, loadProfile, updateAnalysis } from "@/lib/store";

interface Row extends Reference {
  sim: Similarity;
}

const VIEW = (s: ShotSignature) => (s.axis === "sideways" ? "filmed from either end" : s.axis === "forward" ? "filmed from the side" : null);
/** A few facts as one plain sentence: "Club, left-handed, filmed from the side". */
const facts = (...xs: Array<string | null | undefined | false>) => {
  const s = xs.filter(Boolean).join(", ");
  return s && s[0]!.toUpperCase() + s.slice(1);
};

/** `withYours`: the shots on this device are the batter's own (not so for a coach reading a player's report). */
export function ComparePanel({ payload, fps, analysisId, numbers = true, withYours = true }: { payload: AnalysisPayload; fps: number | null; analysisId?: string; numbers?: boolean; withYours?: boolean }) {
  const mine = useMemo(() => signatureOf(payload, fps), [payload, fps]);
  const [refs, setRefs] = useState<Reference[] | null>(null);
  const [own, setOwn] = useState<Reference[]>([]);
  const [players, setPlayers] = useState<Reference[]>([]);
  const [library, setLibrary] = useState<Reference[]>([]);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [sharedId, setSharedId] = useState<string | null>(null);

  useEffect(() => {
    if (!mine) return;
    let alive = true;
    // The textbook model is built by the engine itself: off the first paint.
    const t = setTimeout(() => alive && setRefs(builtInReferences()), 30);
    // The library: only references whose rights are granted reach this page (the database decides).
    listLibraryShots()
      .then(
        (rows) =>
          alive &&
          setLibrary(
            rows
              .filter((r) => r.shot === "front_foot_defence" && r.signature?.values)
              .map((r) => ({
                id: `library_${r.id}`,
                name: r.reference_athletes?.display_name ?? "Library reference",
                note: facts(r.reference_athletes?.kind === "coach_model" ? "a coach's model" : r.reference_athletes?.kind === "generated" ? "made by Aline" : "a player, with permission", VIEW(r.signature)),
                kind: "library" as const,
                signature: r.signature,
                provenance: r.reference_athletes?.kind === "generated" ? PROVENANCE.generated : libraryProvenance(r.source, r.licence_ref, r.rights_expires_at),
              })),
          ),
      )
      .catch(() => {});
    (async () => {
      const all = withYours ? await listAnalyses().catch(() => []) : [];
      const mineStored = analysisId ? all.find((a) => a.id === analysisId) : undefined;
      if (alive) setSharedId(mineStored?.sharedProfileId ?? null);
      const others: Reference[] = [];
      for (const a of all) {
        if (a.id === analysisId) continue;
        const sig = signatureOf(a.payload, null);
        if (sig) others.push({ id: `own_${a.id}`, name: a.title || "Earlier shot", note: new Date(a.recordedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }), kind: "you", signature: sig, provenance: PROVENANCE.yours, when: a.recordedAt });
      }
      if (alive) setOwn(others.slice(0, 20));
      const user = await currentUser().catch(() => null);
      if (!alive) return;
      setSignedIn(!!user);
      if (user) {
        const shared = await listShotProfiles().catch(() => [] as SharedProfile[]);
        if (alive)
          setPlayers(
            shared
              .filter((s) => s.shared && s.analysis_id !== analysisId && s.signature?.values)
              .map((s) => ({
                id: `player_${s.id}`,
                name: s.display_name,
                note: facts(s.skill_level, s.handedness === "left" ? "left-handed" : "right-handed", VIEW(s.signature)),
                kind: "player" as const,
                signature: s.signature,
                provenance: PROVENANCE.shared,
              })),
          );
      }
    })();
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [mine, analysisId, withYours]);

  if (!mine) return null;

  const rows = (xs: Reference[]): Row[] => xs.map((r) => ({ ...r, sim: similarity(mine, r.signature) }));
  const given = rows([...(refs ?? []), ...library]);
  const comparable = given.filter((r) => r.sim.comparable);
  // The others stay listed, with why and what would make them comparable.
  const apart = given.filter((r) => !r.sim.comparable);
  const allYours = rows(own);
  const yours = allYours.filter((r) => r.sim.comparable);
  const yoursApart = allYours.length - yours.length;
  const bestYours = [...yours].sort((a, b) => (b.sim.overall ?? 0) - (a.sim.overall ?? 0)).slice(0, 1);
  const latestYours = yours.slice(0, 2).filter((r) => !bestYours.includes(r));
  // Your shots so far: the middle of your earlier shots filmed the same way. Always there to compare
  // with once you have three, whatever else is comparable (the fallback reference).
  const sameWay = own.filter((r) => r.signature.axis === mine.axis && r.signature.media === "video").length;
  const usualSig = usualSignature(own.map((r) => r.signature), mine.axis);
  const usual = usualSig
    ? rows([{ id: "usual", name: "Your shots so far", note: `The middle of your ${sameWay} earlier shots filmed the same way`, kind: "usual", signature: usualSig, provenance: PROVENANCE.usual }]).filter((r) => r.sim.comparable)
    : [];
  const others = rows(players)
    .filter((r) => r.sim.comparable)
    .sort((a, b) => (b.sim.overall ?? 0) - (a.sim.overall ?? 0));
  const match = (r: Row, hint?: string) => <MatchRow key={r.id} row={r} hint={hint} axis={mine.axis} numbers={numbers} />;

  return (
    <section aria-labelledby="compare-h" className="max-w-3xl space-y-8">
      <header>
        <h3 id="compare-h" className="display text-2xl sm:text-3xl">How close is this shot?</h3>
        <p className="text-fg-muted">
          <Hold
            more={
              <>
                <p>Each check both shots have is compared, and each difference is sized against its coaching range. 100% means the same on all of them.</p>
                <p>Only the same shot, filmed the same way, is compared.</p>
              </>
            }
          >
            100% is the same on every check
          </Hold>
        </p>
      </header>

      <div>
        {refs === null ? <p className="text-fg-muted" role="status">Getting the textbook ready…</p> : <div className="border-t border-line">{comparable.map((r) => match(r))}</div>}
        {apart.length > 0 && (
          <Fold title={`${apart.length} can't be compared with this one`} hint="Why, and what would change it">
            <ul className="space-y-3">
              {apart.map((r) => (
                <li key={r.id}>
                  <span className="font-medium">{r.name}.</span> <span className="text-fg-muted">{r.note}. {r.sim.reasons.join(" ")}</span>
                </li>
              ))}
            </ul>
          </Fold>
        )}
      </div>

      {(usual.length > 0 || bestYours.length > 0) && (
        <Group title="Your other shots">
          {usual.map((r) => match(r))}
          {bestYours.map((r) => match(r, `Your closest, ${r.note}`))}
          {latestYours.map((r) => match(r, r.note))}
          {yoursApart > 0 && (
            <p className="pt-3 text-sm text-fg-subtle">
              {yoursApart === 1 ? "One was" : `${yoursApart} were`} filmed another way or show too little to compare.
            </p>
          )}
        </Group>
      )}

      {signedIn === false && (
        <Link href={`/signin?next=${analysisId ? `/report/${analysisId}` : "/home"}`} className="inline-flex min-h-12 items-center font-medium underline underline-offset-4">
          Sign in to compare with other players
        </Link>
      )}
      {signedIn && (
        <Group title="Other players">
          {others.length === 0 && <p className="py-3 text-fg-muted">Nobody has shared one filmed the same way yet.</p>}
          {others.slice(0, 8).map((r) => match(r, r.note))}
          {analysisId && <ShareShot analysisId={analysisId} signature={mine} payload={payload} sharedId={sharedId} onChange={setSharedId} />}
        </Group>
      )}
    </section>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h4 className="mb-2 text-lg font-semibold">{title}</h4>
      <div className="border-t border-line">{children}</div>
    </section>
  );
}

function MatchRow({ row, hint, axis, numbers }: { row: Row; hint?: string; axis: ShotSignature["axis"]; numbers: boolean }) {
  const s = row.sim.overall;
  if (s === null) return null;
  const { match } = row.sim;
  const domains = SIMILARITY_DOMAINS.map((d) => ({ id: d.id, ...row.sim.domains[d.id] }));
  const apart = match.parts[0] && match.parts[0].similarity < 0.6 ? match.parts[0].name : null;
  return (
    <details className="fold">
      <summary className="flex min-h-[4.5rem] items-center gap-4 py-3 big:flex-wrap big:justify-between big:gap-y-1">
        <span className="min-w-0 flex-1 big:basis-full">
          <span className="block font-semibold">{row.name}</span>
          <span className="mt-0.5 block text-sm text-fg-muted">{hint ?? row.provenance.brief}</span>
        </span>
        <span className={`shrink-0 font-semibold ${numbers ? "num text-2xl" : ""}`}>{numbers ? `${s}%` : likeness(s)}</span>
        <Chevron size={20} className="fold-mark" />
      </summary>
      <div className="space-y-5 pb-7 pt-1">
        <p className="text-fg-muted">
          {row.note}. {row.provenance.label}. {match.parts.length} checks in common{apart ? `; the biggest difference is ${apart.toLowerCase()}` : ""}.
        </p>
        <ul className="divide-y divide-line border-y border-line" aria-label={`Your shot against ${row.name}, by part of the body`}>
          {domains.map((d) => (
            <li key={d.id} className="flex items-baseline justify-between gap-4 py-2.5">
              <span>{d.name}</span>
              <span className={d.score === null ? "text-fg-subtle" : d.score < 65 ? "font-semibold" : "text-fg-muted"}>
                {d.score === null ? "Not compared" : numbers ? <span className="num">{d.score}%</span> : likeness(d.score)}
              </span>
            </li>
          ))}
        </ul>
        {numbers && (
          <Fold title="Check by check" hint={`You, and ${row.kind === "usual" ? "your shots so far" : row.name}`}>
            <ul className="divide-y divide-line border-y border-line">
              {match.parts.map((p) => (
                <li key={p.id} className="py-3">
                  <span className={`block ${p.similarity < 0.6 ? "font-semibold" : ""}`}>{p.name}</span>
                  <span className="block text-sm text-fg-muted">
                    You {fmt(p.id, p.you, p.unit, p.decimals, axis)}, them {fmt(p.id, p.them, p.unit, p.decimals, axis)}
                  </span>
                </li>
              ))}
            </ul>
            {match.path !== null && <p className="mt-3 text-sm text-fg-muted">How the line formed just before contact: {Math.round(match.path * 100)}% alike.</p>}
          </Fold>
        )}
      </div>
    </details>
  );
}

// Everyday units, never a minus sign or milliseconds (the report's rule); "height" is each batter's own.
const def = (id: string) => METRICS.find((d) => d.id === id) ?? FRONTAL_METRICS.find((d) => d.id === id);
const fmt = (id: string, v: number, unit: string, decimals: number, axis: ShotSignature["axis"]) =>
  friendlyValue({ id, unit, decimals, value: v, range: (def(id)?.range ?? null) as Metric["range"], inRange: null, ...(axis ? { axis } : {}) });

function ShareShot({ analysisId, signature, payload, sharedId, onChange }: { analysisId: string; signature: ShotSignature; payload: AnalysisPayload; sharedId: string | null; onChange: (id: string | null) => void }) {
  const [name, setName] = useState(() => loadProfile().displayName || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (sharedId)
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 py-4">
        <span>Your shot is shared.</span>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await unshareShotProfile(sharedId);
              await updateAnalysis(analysisId, { sharedProfileId: null });
              onChange(null);
            } catch {
              setErr("It couldn't be taken back just now. Try again in a moment.");
            } finally {
              setBusy(false);
            }
          }}
        >
          Stop sharing
        </button>
        {err && <p className="w-full text-sm text-bad" role="alert">{err}</p>}
      </div>
    );
  return (
    <Fold title="Let other batters compare" hint="Shares its numbers and a name you choose, not the video">
      <form
        className="flex max-w-md flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return setErr("Choose a name to show.");
          setBusy(true);
          setErr("");
          try {
            const profile = loadProfile();
            const stored = await getAnalysis(analysisId);
            const id = await shareShotProfile({ analysisId, displayName: name, handedness: payload.handedness ?? profile.handedness, skill: profile.skill, signature, engineVersion: payload.versions.engine });
            if (stored) await updateAnalysis(analysisId, { sharedProfileId: id });
            onChange(id);
          } catch {
            setErr("It couldn't be shared just now. Try again in a moment.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="min-w-0 flex-1">
          <span className="font-medium">Name to show</span>
          <input className="field mt-1.5" maxLength={40} autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button className="btn btn-ghost" disabled={busy}>
          {busy ? "Sharing…" : "Share"}
        </button>
      </form>
      {err && <p className="mt-2 text-sm text-bad" role="alert">{err}</p>}
    </Fold>
  );
}
