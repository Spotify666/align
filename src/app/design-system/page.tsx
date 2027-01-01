import type { Metadata } from "next";
import Link from "next/link";
import { Fold } from "@/components/common/fold";
import { Hold } from "@/components/common/hold";
import { AnswerLines, Angle } from "@/components/report/answer";
import { Measure, MeasureList } from "@/components/report/measure";
import { CaptureChecklist } from "@/components/report/panels";
import { StatusPill } from "@/components/report/status";
import { TrackKey } from "@/components/report/track";
import { Choices } from "@/components/design/choices";
import { plainSummary } from "@/engine/summary";
import { forDisplay } from "@/lib/display-text";
import { sampleAnalysis } from "@/lib/demo";

export const metadata: Metadata = { title: "Design system" };

// The tokens (globals.css, `:root[data-ui="2"]`): the value in the dark theme, then in daylight.
const TOKENS: Array<[string, string, string, string]> = [
  ["Field", "#050505", "#f4f1e8", "The page"],
  ["Ground", "#121212", "#f4f1e8", "Panels"],
  ["Raised", "#1a1a1a", "#ebe7da", "Controls"],
  ["Rule", "#2a2a28", "#cecbc4", "Hairlines"],
  ["Chalk", "#f4f1e8", "#050505", "Text"],
  ["Dust", "#a9a59d", "#55534e", "Second text"],
  ["The line", "#ff6a00", "#b54700", "The line, the moment, the one main action"],
  ["Good", "#7fb89a", "#0b6b4f", "Right"],
  ["Check", "#e0b354", "#855000", "Unsure"],
  ["Fault", "#e8736a", "#b02e25", "Went wrong"],
];

const Block = ({ title, rule, children }: { title: string; rule: string; children: React.ReactNode }) => (
  <section className="border-t border-line pt-8">
    <h2 className="display text-2xl sm:text-3xl">{title}</h2>
    <p className="mt-1.5 max-w-xl text-fg-muted">{rule}</p>
    <div className="mt-5">{children}</div>
  </section>
);

/** The parts every screen is built from, drawn with the app's own components, so this page can't fall behind them. */
export default function DesignSystemPage() {
  const valid = forDisplay(sampleAnalysis("valid_ffd")!.payload);
  const drive = forDisplay(sampleAnalysis("drive")!.payload);
  const unread = forDisplay(sampleAnalysis("capture_failed")!.payload);
  const photo = forDisplay(sampleAnalysis("photo")!.payload);
  const sum = plainSummary(valid, { mediaKind: "video" });
  const shown = ["line_head", "front_knee_flexion", "bat_pad_gap"].flatMap((id) => valid.metrics.find((m) => m.id === id) ?? []);
  return (
    <div className="mx-auto max-w-4xl space-y-12 px-4 py-10 sm:px-6 sm:py-14">
      <header>
        <h1 className="display text-[min(2.4rem,15vw)] sm:text-6xl">What Aline is built from</h1>
        <p className="mt-4 text-lg text-fg-muted">
          <Hold
            more={
              <>
                <p>Orange is the line, the moment being looked at, and the one main action. It isn&apos;t used for backgrounds, or to mean good.</p>
                <p>A state always has a word as well as a colour. Everything here is drawn by the app&apos;s own parts, from generated examples.</p>
              </>
            }
          >
            A dark field, warm white, one orange
          </Hold>
        </p>
        <Link href="/design" className="btn btn-ghost mt-5">Every screen, in order</Link>
      </header>

      <Block title="Colours" rule="Dark on the left, daylight on the right. A test holds every pair of text and ground to a readable contrast.">
        <ul className="grid grid-cols-2 gap-3 big:grid-cols-1 sm:grid-cols-5">
          {TOKENS.map(([name, dark, light, use]) => (
            <li key={name}>
              <span aria-hidden className="flex h-16 overflow-hidden rounded-2xl border border-line">
                <span className="flex-1" style={{ background: dark }} />
                <span className="flex-1" style={{ background: light }} />
              </span>
              <p className="mt-2 font-semibold">{name}</p>
              <p className="text-sm text-fg-muted">{use}</p>
            </li>
          ))}
        </ul>
      </Block>

      <Block title="Type" rule="Archivo for headlines, Geist for everything else. Sentence case, nothing smaller than 13 px.">
        <p className="display text-4xl sm:text-5xl">Every shot, explained.</p>
        <p className="mt-3 text-lg">Get your head over your front foot.</p>
        <p className="mt-1 text-sm text-fg-muted">6% of your height behind</p>
      </Block>

      <Block title="Actions" rule="One orange action on a screen. Every control is at least 44 px, for any thumb.">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-primary btn-lg">Check your shot</button>
          <button type="button" className="btn btn-ghost btn-lg">See your drill</button>
        </div>
      </Block>

      <Block title="Choices" rule="All the answers in sight, none behind a menu.">
        <Choices />
      </Block>

      <Block title="The answer" rule="At most five sentences: what was good, the one thing to fix, what to remember.">
        <div className="flex items-start justify-between gap-6 big:flex-wrap">
          <p className="display text-3xl">{sum.verdict}</p>
          <Angle label={sum.angle.short} />
        </div>
        <AnswerLines lines={sum.lines} className="mt-5 max-w-xl" />
      </Block>

      <Block title="Results" rule="The unsure ones are as finished as the sure ones, and always say what to do next.">
        <div className="flex flex-wrap gap-2">
          {[valid, drive, unread, photo].map((p) => (
            <StatusPill key={p.analysis_id} payload={p} />
          ))}
        </div>
      </Block>

      <Block title="A check" rule="The bar is the range, the point is the batter. One that wasn't read says so instead of showing zero.">
        <TrackKey usual={false} />
        <MeasureList>
          {shown.map((m) => (
            <Measure key={m.id} m={m} />
          ))}
        </MeasureList>
      </Block>

      <Block title="A recording that can't be read" rule="What was wrong, and the one change that fixes it.">
        <div className="border-y border-line">
          <CaptureChecklist checks={unread.capture.checks} />
        </div>
      </Block>

      <Block title="More, when asked" rule="A closed row opens where it is. A small i opens the full text.">
        <div className="border-t border-line">
          <Fold title="How to film" hint="Six to eight metres away, side on">
            <p>Phone on a stand or a bag, the whole batter in the picture, sun behind you.</p>
          </Fold>
        </div>
      </Block>
    </div>
  );
}
