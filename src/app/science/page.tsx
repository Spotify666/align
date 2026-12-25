import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Fold } from "@/components/common/fold";
import { OpenOnHash } from "@/components/common/open-on-hash";
import { BFD_SOURCES } from "@/components/guide/back-foot-guide";
import { LineFigure } from "@/components/science/line-figure";
import { analyze } from "@/engine/analyze";
import { availability, SETUPS } from "@/engine/availability";
import { BFD_METRICS, BFD_METRIC_VERSION } from "@/engine/backfoot-defs";
import { PROTOTYPES, SHOT_DISPLAY } from "@/engine/classify";
import { DRILL_LIBRARY_VERSION } from "@/engine/coaching";
import { FIXTURE_SPECS, fixture } from "@/engine/fixtures";
import { MODEL_ROUTES } from "@/engine/llm/eval";
import { PROVISIONAL_MEASURES } from "@/engine/provisional";
import { CLASSIFIER_VERSION, ENGINE_VERSION, INDEX_WEIGHTS_VERSION, METRICS, METRIC_VERSION, POSE_MODEL, REGISTRY_HASH, THRESHOLDS, type MetricDefinition } from "@/engine/registry";
import { friendlyRange } from "@/engine/summary";
import { heroData } from "@/lib/hero-geometry";
import { GROUP, MEANS } from "@/lib/measure-words";
import { SHOT_NAME } from "@/lib/shot-words";

export const metadata: Metadata = { title: "How it's measured" };

// How a result is made: the order the engine decides in, with the line it reads drawn from a
// real analysis, then every rule in full, one closed row each. Everything is read from the
// engine itself, so the page can't say something the analysis doesn't do.

const ORDER: Array<[string, string]> = [
  ["Is the recording good enough?", "Size, frame rate, light, shake, and the whole batter in the picture. If not, it stops here and says what to change."],
  ["Can the body be followed?", "Seventeen points, picture by picture, on your device. The bat and ball are followed once you mark them."],
  ["What ball was it?", "Where it bounced and how high it came, if the ball was marked. No ball, no claim."],
  ["Which shot was it?", "Compared with every shot Aline knows. \"None of these\" is an answer too."],
  ["Is it a defence Aline grades?", "A strict test. Without the bat and ball, the body has to show the defence's whole definition, and the report says they weren't seen."],
  ["Only then, how was it played?", "Each measure against its range, then the one thing to fix and a drill for it."],
];

const REFERENCES: Array<[string, string]> = [
  ["https://pubmed.ncbi.nlm.nih.gov/10189076/", "Stretch and others, 1998: the front-foot drive and the forward defence"],
  ["https://www.researchgate.net/publication/5912436_The_position_of_the_head_and_centre_of_mass_during_the_front_foot_off-drive_in_skilled_and_less-skilled_cricket_batsmen", "Taliep and others, 2007: head and balance at contact, skilled and less-skilled batters"],
  ["https://doi.org/10.1371/journal.pcbi.1011462", "OpenCap: movement measured with several phones"],
  ["https://arxiv.org/abs/1907.03698", "TrackNet: following small, fast balls"],
  ["https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker", "MediaPipe Pose Landmarker: the model that finds the body"],
  ["https://openaccess.thecvf.com/content/ICCV2023/papers/Zhu_MotionBERT_A_Unified_Perspective_on_Learning_Human_Motion_Representations_ICCV_2023_paper.pdf", "MotionBERT: 3D from one camera"],
];

export default function SciencePage() {
  const track = fixture("session3d");
  const result = analyze(track, { analysisId: "science", createdAt: "2026-01-01T00:00:00.000Z" });
  const contact = result.events.find((e) => e.type === "contact")?.frame ?? Math.round(track.body.length / 2);
  const line = result.line ? heroData(track, contact, result.line.bands) : null;
  const compare = ["front_foot_defence", "back_foot_defence", "front_foot_drive", "pull"] as const;

  return (
    <div className="mx-auto max-w-3xl px-4 pb-16 pt-6 sm:px-6 sm:pt-12">
      <OpenOnHash />
      <h1 className="display text-[2.4rem] sm:text-5xl">How it&apos;s measured</h1>
      <p className="mt-3 text-lg text-fg-muted">Aline measures first and explains after. It is new: its ranges come from coaching and haven&apos;t been tested on enough real players yet.</p>

      {line && <div className="mt-8"><LineFigure data={line} /></div>}

      <section id="order" aria-labelledby="order-h" className="mt-12 scroll-mt-24">
        <h2 id="order-h" className="display text-2xl sm:text-3xl">In this order, every time</h2>
        <ol className="mt-3 divide-y divide-line border-y border-line">
          {ORDER.map(([title, says], i) => (
            <li key={title} className="flex gap-4 py-4">
              <span className="num w-5 shrink-0 font-semibold text-brand" aria-hidden>{i + 1}</span>
              <div>
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-0.5 text-fg-muted">{says}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="full-h" className="mt-12">
        <h2 id="full-h" className="display text-2xl sm:text-3xl">The rules in full</h2>
        <div className="mt-3 border-t border-line">
          <Fold as="h3" id="metrics" title="Front-foot defence" hint={`${METRICS.length} measures and their ranges`}>
            <Measures of={METRICS} />
          </Fold>
          <Fold as="h3" id="back-foot" title="Back-foot defence" hint={`${BFD_METRICS.length} measures and their ranges`}>
            <p className="text-fg-muted">Read from the back foot, the base of this shot. No published measurements of it were found, so every range is coaching geometry.</p>
            <Link className="mb-4 inline-flex min-h-11 items-center font-medium underline decoration-line-strong underline-offset-4" href="/guide#back-foot">How the shot is played</Link>
            <Measures of={BFD_METRICS} />
          </Fold>

          <Fold as="h3" id="availability" title="What each recording can give" hint="By where the camera stood">
            <dl className="grid gap-x-6 gap-y-1 text-fg-muted sm:grid-cols-3">
              {[["Graded", "measured, and held to its range"], ["Shown", "measured, not judged"], ["No", "can't be read this way"]].map(([t, d]) => (
                <div key={t}><dt className="inline font-semibold text-fg">{t}:</dt> <dd className="inline">{d}</dd></div>
              ))}
            </dl>
            {(["front_foot_defence", "back_foot_defence"] as const).map((shot) => {
              const tables = SETUPS.map((s) => availability(shot, s.conditions));
              return (
                <Table key={shot} name={`${SHOT_NAME[shot]}: what each recording can give`} heading={SHOT_NAME[shot]} head={["Measure", ...SETUPS.map((s) => s.label)]} wide>
                  {tables[0]!.map((row, i) => (
                    <tr key={row.id}>
                      <th scope="row" className="py-2.5 pr-4 text-left align-top font-medium">{row.name}</th>
                      {tables.map((t, k) => {
                        const a = t[i]!;
                        return (
                          <td key={SETUPS[k]!.id} className="py-2.5 pr-4 align-top">
                            <span className={a.state === "graded" ? "text-ok" : a.state === "shown" ? "text-fg" : "text-fg-subtle"}>{a.state === "graded" ? "Graded" : a.state === "shown" ? "Shown" : "No"}</span>
                            {a.why && <span className="block text-sm text-fg-subtle">{a.why}</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </Table>
              );
            })}
          </Fold>

          <Fold as="h3" id="ontology" title="How shots are told apart" hint="Two graded; the others are recognised">
            <p className="text-fg-muted">Each shot has a typical band for each feature, written by coaches. A recording is scored on how well it fits. The scores compare shots with each other; they are not the odds of being right.</p>
            <Table name="Shot features compared" head={["Feature", ...compare.map((c) => SHOT_DISPLAY[c])]} wide>
              {Object.keys(PROTOTYPES.front_foot_defence).map((f) => (
                <tr key={f}>
                  <th scope="row" className="py-2.5 pr-4 text-left font-normal text-fg-muted">{f.replaceAll("_", " ")}</th>
                  {compare.map((c) => {
                    const b = (PROTOTYPES[c] as Record<string, readonly number[]>)[f];
                    return <td key={c} className="num py-2.5 pr-4">{b ? `${b[0]} to ${b[1]}` : "–"}</td>;
                  })}
                </tr>
              ))}
            </Table>
            <p className="mt-3 text-sm text-fg-subtle">In shares of standing height, degrees, or height a second.</p>
          </Fold>

          <Fold as="h3" id="photos" title="Photos" hint="The position, never the shot">
            <div className="space-y-3 text-fg-muted">
              <p>A photo is taken to be the moment of contact. From the side, seven things are checked: stride, front knee, back leg, head over the front knee, lean, weight over the front foot, and hands ahead of the knee. At an angle, four of them.</p>
              <p>It can&apos;t show timing, the bat&apos;s path or the ball, and a drive can look the same at contact. So a photo never confirms the shot and never gets a score.</p>
            </div>
          </Fold>

          <Fold as="h3" id="index" title="The technique index" hint="A summary, read last">
            <div className="space-y-3 text-fg-muted">
              <p>Shown only for a confirmed defence with at least {THRESHOLDS["index.min_domains"].value} of 6 areas measured. Each measure scores 1 inside its range and less the further outside it is; the index is their weighted average out of 100.</p>
              <p>Outside the range a measure scores exp(−½·(d/0.5)²), where d is the distance out in half-widths of the range. The band shown comes from scoring again at one uncertainty either way.</p>
            </div>
          </Fold>

          <Fold as="h3" id="thresholds" title="Every limit" hint={`${Object.keys(THRESHOLDS).length} numbers, each with its reason`}>
            <p className="text-fg-muted">Every number the analysis compares against is kept in one place. Change any of them and the fingerprint under Versions changes.</p>
            <Table name="Limits" head={["Limit", "Value", "Why"]} wide>
              {Object.entries(THRESHOLDS).map(([k, t]) => (
                <tr key={k}>
                  <th scope="row" className="num max-w-48 break-words py-2.5 pr-4 text-left align-top text-sm font-normal">{k}</th>
                  <td className="num whitespace-nowrap py-2.5 pr-4 align-top">{t.value} {t.unit}</td>
                  <td className="py-2.5 align-top text-fg-muted">{t.rationale}</td>
                </tr>
              ))}
            </Table>
          </Fold>

          <Fold as="h3" id="provisional" title="Not used yet" hint="Written down so it can be reviewed">
            {PROVISIONAL_MEASURES.map((m) => (
              <section key={m.id} className="space-y-3 text-fg-muted">
                <h4 className="font-semibold text-fg">{m.name}: off</h4>
                <p><span className="text-fg">Why.</span> {m.rationale}</p>
                <p><span className="text-fg">How.</span> {m.formula}</p>
                <p><span className="text-fg">Needs.</span> {m.needs.join("; ")}.</p>
                <p><span className="text-fg">How sure.</span> {m.uncertainty}</p>
                <p className="text-fg">Before it is turned on:</p>
                <ul className="list-disc space-y-1 pl-5">{m.toEnable.map((t) => <li key={t}>{t}</li>)}</ul>
              </section>
            ))}
          </Fold>

          <Fold as="h3" id="validation" title="How it is tested" hint="Tested on made-up batters, not yet on enough real ones">
            <div className="space-y-3 text-fg-muted">
              <p>Every change runs against generated batters whose movement is known exactly, including pulls that must never be passed as a defence. The same clip must always give the same answer.</p>
              <p className="border-l-2 border-warn pl-4"><span className="font-medium text-fg">Not done: a proper test on real athletes.</span> Before Aline can claim to be accurate, other shots must pass as a defence less than 2 times in 100, and at least 90 in 100 clear defences must be recognised.</p>
            </div>
            <ul className="mt-5 divide-y divide-line border-y border-line">
              {FIXTURE_SPECS.map((f) => (
                <li key={f.key}>
                  <Link href={`/sample/${f.key}`} prefetch={false} className="block py-3 hover:bg-tint">
                    <span className="block font-medium">{f.title}</span>
                    <span className="block text-sm text-fg-subtle">{f.expectation}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Fold>

          <Fold as="h3" id="llm" title="The written report" hint="It explains the evidence, and never measures">
            <p className="text-fg-muted">The words come from a fixed template or, where one is switched on, a language model given only the finished result. Every number it writes must match the evidence it points to. A report that contradicts the result, makes up a measure or sounds medical is thrown away, and the template is used.</p>
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {MODEL_ROUTES.map((r) => (
                <li key={r.id} className="py-3">
                  <span className="num block break-words">{r.model}</span>
                  <span className="block text-sm text-fg-muted">{r.role}. {r.implemented ? "Built." : "Being compared, not used."}</span>
                </li>
              ))}
            </ul>
          </Fold>

          <Fold as="h3" id="refs" title="Sources" hint="Papers, coaching guides and tools">
            <ul className="divide-y divide-line border-y border-line">
              {[...REFERENCES, ...BFD_SOURCES.map((s) => [s.href, `${s.name}: the back-foot defence`] as [string, string])].map(([href, name]) => (
                <li key={href}><a className="flex min-h-12 items-center py-2.5 underline decoration-line-strong underline-offset-4 hover:decoration-current" href={href} rel="noreferrer">{name}</a></li>
              ))}
            </ul>
          </Fold>

          <Fold as="h3" id="versions" title="Versions" hint={`Engine ${ENGINE_VERSION}`}>
            <dl className="divide-y divide-line border-y border-line">
              {[["Engine", ENGINE_VERSION], ["Front-foot measures", METRIC_VERSION], ["Back-foot measures", BFD_METRIC_VERSION], ["Shot recognition", CLASSIFIER_VERSION], ["Body model", POSE_MODEL], ["Drills", DRILL_LIBRARY_VERSION], ["Technique index", INDEX_WEIGHTS_VERSION], ["Fingerprint of every limit", REGISTRY_HASH]].map(([k, v]) => (
                <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5"><dt className="text-fg-muted">{k}</dt><dd className="num break-all">{v}</dd></div>
              ))}
            </dl>
          </Fold>
        </div>
      </section>
    </div>
  );
}

/** A defence's measures, in the groups a report uses: what each says, its range, and where the range comes from. */
function Measures({ of }: { of: MetricDefinition[] }) {
  const groups = [...new Set(of.map((m) => GROUP[m.domain]))];
  return (
    <div className="space-y-8">
      {groups.map((g) => (
        <section key={g} aria-label={g}>
          <h4 className="font-semibold">{g}</h4>
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {of.filter((m) => GROUP[m.domain] === g).map((m) => (
              <li key={m.id} className="py-3.5">
                <p className="font-medium">{m.name}</p>
                <p className="text-fg-muted">{MEANS[m.id] ?? m.meaning}</p>
                {m.range ? (
                  <p className="mt-1">
                    Aim for {friendlyRange({ ...m, value: null, inRange: null, range: { ...m.range, kind: "provisional_coaching", source: "", cohort: "" } })} <span className="num text-sm text-fg-subtle">({m.range.lo} to {m.range.hi} {m.unit || "ratio"})</span>
                  </p>
                ) : (
                  <p className="mt-1">No range: set beside your own usual.</p>
                )}
                {m.rangeSideways && <p className="num text-sm text-fg-subtle">From either end: {m.rangeSideways.lo} to {m.rangeSideways.hi}</p>}
                {m.basis && <p className="mt-1 text-sm text-fg-subtle">{m.basis}</p>}
                {m.only && <p className="mt-1 text-sm text-fg-subtle">From a {m.only} only.</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** A table that scrolls inside itself on a narrow screen, never the page. */
function Table({ name, heading, head, wide, children }: { name: string; heading?: string; head: string[]; wide?: boolean; children: ReactNode }) {
  return (
    <div className="mt-6">
      {heading && <h4 className="mb-1 font-semibold">{heading}</h4>}
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={name}>
        <table className={`w-full ${wide ? "min-w-[40rem]" : ""}`}>
          <thead>
            <tr className="border-b border-line text-left text-sm text-fg-subtle">
              {head.map((h) => <th key={h} scope="col" className="py-2.5 pr-4 font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">{children}</tbody>
        </table>
      </div>
    </div>
  );
}
