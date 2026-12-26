import Link from "next/link";
import type { Metadata } from "next";
import { Chevron } from "@/components/icons";
import { STATUS_META, statusKey } from "@/components/report/status";
import { plainSummary } from "@/engine/summary";
import { sampleAnalysis } from "@/lib/demo";
import { plainWords } from "@/lib/display-text";
import { SAMPLES } from "@/lib/sample-names";

export const metadata: Metadata = { title: "Sample results" };

// Every answer Aline can give, on examples made by its own generator: what was filmed, and the
// answer it gets, taken from the real analysis when the site is built.
export default function SamplesIndex() {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-14 pt-6 sm:px-6 sm:pt-10">
      <h1 className="display text-title sm:text-5xl">Sample results</h1>
      <p className="mt-3 text-lg text-fg-muted">Every answer Aline can give, on made-up batters.</p>
      {SAMPLES.map((group) => (
        <section key={group.title} className="mt-10" aria-label={group.title}>
          <h2 className="display text-2xl sm:text-3xl">{group.title}</h2>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {group.items.map(({ key, name }) => {
              const { payload } = sampleAnalysis(key)!;
              const m = STATUS_META[statusKey(payload)];
              return (
                <li key={key}>
                  <Link href={`/sample/${key}`} prefetch={false} className="flex min-h-[4.5rem] items-center gap-4 py-3 hover:bg-tint">
                    <m.Icon size={22} aria-hidden className={`shrink-0 ${m.tone}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{name}</span>
                      <span className="block text-fg-muted">{plainWords(plainSummary(payload, { mediaKind: payload.mode === "posture_screen" ? "photo" : "video" }).verdict)}</span>
                    </span>
                    <Chevron size={20} className="shrink-0 text-fg-subtle big:hidden" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
