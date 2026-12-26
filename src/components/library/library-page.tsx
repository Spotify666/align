"use client";
// The reference library: everything a shot can be compared with, each with where it comes from.
// Your own (your usual, built from your shots on this device), made by Aline (not a real
// player), from research (numbers only, licence not yet confirmed) and players who signed a
// permission (shown only once their rights are recorded: the database hides the rest).

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { signatureOf, type ShotSignature } from "@/engine/signature";
import { usualSignature } from "@/engine/similarity";
import { isSiteAdmin, listLibraryShots, type LibraryShot } from "@/lib/cloud";
import { builtInReferences, libraryProvenance, PROVENANCE, type Provenance } from "@/lib/compare";
import { listAnalyses } from "@/lib/store";

interface Entry {
  id: string;
  name: string;
  covers: string;
  provenance: Provenance;
}

const VIEW = (s: ShotSignature) => (s.axis === "sideways" ? "from either end" : s.axis === "forward" ? "from the side" : "camera position not known");

export function LibraryPage() {
  const [yours, setYours] = useState<Entry[] | null>(null);
  const [signed, setSigned] = useState<Entry[] | null>(null);
  const [unreached, setUnreached] = useState(false);
  const [admin, setAdmin] = useState(false);
  const builtIn: Entry[] = builtInReferences().map((r) => ({ id: r.id, name: r.name, covers: `Front-foot defence, ${VIEW(r.signature)}`, provenance: r.provenance }));

  useEffect(() => {
    let alive = true;
    isSiteAdmin().then((ok) => alive && setAdmin(ok)).catch(() => {});
    listAnalyses()
      .then((all) => {
        const sigs = all.map((a) => signatureOf(a.payload, null)).filter((s): s is ShotSignature => !!s);
        const mine: Entry[] = [];
        for (const axis of ["forward", "sideways"] as const) {
          const u = usualSignature(sigs, axis);
          const n = sigs.filter((s) => s.axis === axis && s.media === "video").length;
          if (u) mine.push({ id: `usual_${axis}`, name: "Your shots so far", covers: `The middle of your ${n} front-foot defences ${VIEW(u)}`, provenance: PROVENANCE.usual });
        }
        if (alive) setYours(mine);
      })
      .catch(() => alive && setYours([]));
    listLibraryShots()
      .then(
        (rows: LibraryShot[]) =>
          alive &&
          setSigned(
            rows.map((r) => ({
              id: r.id,
              name: r.reference_athletes?.display_name ?? "Library reference",
              covers: `${r.shot === "back_foot_defence" ? "Back-foot" : "Front-foot"} defence, ${VIEW(r.signature)}`,
              provenance: r.reference_athletes?.kind === "generated" ? PROVENANCE.generated : libraryProvenance(r.source, r.licence_ref, r.rights_expires_at),
            })),
          ),
      )
      .catch(() => {
        if (!alive) return;
        setSigned([]);
        setUnreached(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-3xl px-4 pb-14 pt-6 sm:px-6 sm:pt-10">
      <h1 className="display text-title sm:text-5xl">Reference library</h1>
      <p className="mt-3 text-lg text-fg-muted">What your shot can be set beside. Open a report&apos;s Comparison to do it.</p>

      <Group title="Yours" entries={yours} waiting="Reading your shots…" none="Check three front-foot defences filmed the same way, and the middle of them appears here." />
      {/* What sits under the batter's own comes with it, so nothing on the page moves when it arrives. */}
      <div className={yours ? undefined : "invisible"}>
        <Group title="Built in" entries={builtIn} />
        <Group title="Players" entries={signed} waiting="Opening the library…" none={unreached ? "The library couldn't be reached. The others still work." : "None yet. A player appears here only with their signed permission."} />
      </div>

      {admin && <Link href="/library/manage" className="btn btn-ghost mt-8">Record a permission</Link>}
    </div>
  );
}

function Group({ title, entries, waiting, none }: { title: string; entries: Entry[] | null; waiting?: string; none?: ReactNode }) {
  return (
    <section className="mt-10" aria-label={title}>
      <h2 className="display text-2xl sm:text-3xl">{title}</h2>
      {!entries?.length ? (
        <p className="mt-2 text-fg-muted">{entries ? none : waiting}</p>
      ) : (
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {entries.map((e) => (
            <li key={e.id} className="py-4">
              <p className="font-semibold">{e.name}</p>
              <p>{e.covers}</p>
              <p className="mt-1 text-sm text-fg-muted">{e.provenance.label}.</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
