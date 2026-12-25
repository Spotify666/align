"use client";
// The app home's "what to do next" (docs/13, section 3): the last answer and its one fix, one row
// that opens that report. Before there is a shot, the same row opens a sample. One height either
// way, so nothing under it moves when the device's saved shots arrive.

import Link from "next/link";
import { useEffect, useState } from "react";
import { Chevron } from "@/components/icons";
import { plainSummary, readingLevel } from "@/engine/summary";
import { forDisplay } from "@/lib/display-text";
import { listAnalyses, loadProfile, type StoredAnalysis } from "@/lib/store";

/** The last shot in a few words: what to fix, or the answer when there is nothing to fix. */
function lastWords(a: StoredAnalysis): string {
  const profile = loadProfile();
  const sum = plainSummary(forDisplay(a.payload), {
    level: readingLevel(profile.ageBand, a.session?.level ?? profile.level),
    unchosen: a.session?.intended === null,
  });
  const fix = sum.lines.find((l) => l.kind === "fix")?.text;
  return fix ? `Fix: ${fix}` : sum.verdict;
}

export function HomeNext() {
  // undefined while the device is being read; null when nothing has been checked yet.
  const [last, setLast] = useState<StoredAnalysis | null | undefined>(undefined);
  useEffect(() => {
    listAnalyses()
      .then((all) => setLast([...all].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null))
      .catch(() => setLast(null));
  }, []);

  const row = last
    ? { href: `/report/${last.id}`, title: "Your last shot", text: lastWords(last) }
    : { href: "/sample/valid_ffd", title: "See a sample result", text: "What comes back after a check." };
  return (
    <Link
      href={row.href}
      prefetch={false}
      aria-hidden={last === undefined || undefined}
      tabIndex={last === undefined ? -1 : undefined}
      className={`mt-8 flex min-h-24 items-center justify-between gap-4 border-y border-line py-3 transition-opacity duration-150 hover:bg-tint sm:min-h-20 ${last === undefined ? "opacity-0" : ""}`}
    >
      <span className="min-w-0">
        <span className="block font-semibold">{row.title}</span>
        <span className="mt-0.5 line-clamp-2 text-fg-muted">{row.text}</span>
      </span>
      <Chevron size={20} className="shrink-0 text-fg-subtle" />
    </Link>
  );
}
