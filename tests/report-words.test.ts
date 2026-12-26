import { readdirSync, readFileSync } from "node:fs";
import { createElement as h, Fragment, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ComparePanel } from "@/components/report/compare-panel";
import { EvidenceSection } from "@/components/report/evidence-section";
import { ProgressSection } from "@/components/report/progress-section";
import { ReportView } from "@/components/report/report-view";
import { TechnicalSection } from "@/components/report/technical-section";
import { TrainingSection } from "@/components/report/training-section";
import { BFD_METRICS } from "@/engine/backfoot-defs";
import { FRONTAL_METRICS } from "@/engine/frontal";
import { levelFromReading, present } from "@/engine/present";
import { METRICS } from "@/engine/registry";
import { buildResult } from "@/engine/result";
import { friendlyRange, friendlyValue, type ReadingLevel } from "@/engine/summary";
import type { AgeView } from "@/lib/age-view";
import { SAMPLE_ORDER, sampleWithBaseline } from "@/lib/demo";
import { forDisplay, PLAIN } from "@/lib/display-text";
import { MEANS } from "@/lib/measure-words";
import { reportOnPaper } from "@/lib/report-paper";
import { EVENT_LABEL, foundBy } from "@/lib/viz";

// What a batter reads on a report, whole: every section of every sample, with every closed part
// open. No minus signs, no milliseconds, no word written for engineers (standing rule 8).

// A closed part draws nothing until it is opened: here every one is open.
vi.mock("@/components/report/part", () => ({ Part: ({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) => h("section", null, title, " ", hint, " ", children) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));

/** Everyone a report is written for: an age group, and how plainly they read. */
const READERS: ReadonlyArray<readonly [AgeView, ReadingLevel]> = [["child", "simple"], ["teen", "simple"], ["teen", "plain"], ["teen", "detailed"], ["adult", "simple"], ["adult", "plain"], ["adult", "detailed"]];

const ALL = [...METRICS, ...FRONTAL_METRICS, ...BFD_METRICS];
const MINUS = /(^|[\s(>])[-−]\d/;
const MS = /\d ?ms\b/;
/** Words from the engine's side of the app that mean nothing to a batter. */
const INSIDE = ["× stature", "× height a", "proxy", "3D Session", "calibrated phones", "landmark", "prototype", "classifier", "DEMO", "undefined", "NaN", "[object", "null", "0–1", "Plant", "Trigger", "± "];
/** Where a coach reads how a range was made, the engine's own terms stay ("built from the few published measurements…"). */
const ALLOWED = /Where the range comes from:[^<]*/g;
/** Version names, kept so a result can be traced ("prototype-bands-0.5.0"). */
const VERSION = /\b[a-z-]+-\d+\.\d+\.\d+\b/g;

const text = (el: ReactNode) =>
  renderToStaticMarkup(h(Fragment, null, el))
    .replace(ALLOWED, "")
    .replace(/<style[\s\S]*?<\/style>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replaceAll("&#x27;", "'")
    .replaceAll("&amp;", "&")
    .replace(VERSION, "")
    .replace(/\s+/g, " ");

describe("every word of a sample report", () => {
  for (const key of SAMPLE_ORDER) {
    it(key, () => {
      const s = sampleWithBaseline(key)!;
      const p = forDisplay(s.payload);
      const result = buildResult(p, s.obs);
      const nothing = () => {};
      const found = new Set<string>();
      const around = (words: string, i: number) => `…${words.slice(Math.max(0, i - 50), i + 60)}…`;
      for (const [age, level] of READERS) {
        const model = present(p, levelFromReading(level), []);
        const shown: Record<string, string> = {
          answer: text(h(ReportView, { payload: s.payload, obs: s.obs, back: { href: "/sample", label: "Sample reports" }, printHref: "/" })),
          evidence: text(h(EvidenceSection, { p, obs: s.obs, result, model, level, age, viewer: { current: null }, reference: s.reference, onSeek: nothing, onMore: nothing })),
          training: text(h(TrainingSection, { p, obs: s.obs, level, age, recordHref: "/check" })),
          comparison: text(h(ComparePanel, { payload: p, fps: s.obs.media.fps, numbers: level !== "simple" })),
          progress: text(h(ProgressSection, { baseline: s.comparisons, metrics: p.metrics, numbers: level !== "simple" })),
          technical: text(h(TechnicalSection, { p, stored: s.payload, obs: s.obs, result, baseline: s.comparisons, onSeek: nothing })),
          paper: text(JSON.stringify(reportOnPaper(p, { age, level, mediaKind: s.obs.media.kind }), (_, v) => (v === null || typeof v === "boolean" ? undefined : v)).replaceAll('"', " ")),
        };
        for (const [part, words] of Object.entries(shown)) {
          for (const re of [MINUS, MS]) if (re.test(words)) found.add(`${part}: ${around(words, words.search(re))}`);
          for (const w of INSIDE) if (words.includes(w)) found.add(`${part}, "${w}": ${around(words, words.indexOf(w))}`);
        }
        // The simplest level has no numbers in its checks.
        if (level === "simple") expect(shown.progress).not.toMatch(/\d%/);
        // Under 13: a picture and a drill, never a list of checks to read.
        if (age === "child") {
          for (const part of ["evidence", "training", "paper"]) expect(shown[part], part).not.toMatch(/Your checks|% of your height|\d°/);
          expect(reportOnPaper(p, { age, level, mediaKind: s.obs.media.kind }).checks).toEqual([]);
        }
      }
      expect([...found]).toEqual([]);
    });
  }
});

describe("a measure", () => {
  it("says what it is in plain words, whichever it is", () => {
    for (const m of ALL) {
      const said = MEANS[m.id];
      expect(said, m.id).toBeTruthy();
      expect(said!.split(/\s+/).length, m.id).toBeLessThanOrEqual(26);
      expect(said, m.id).not.toMatch(/negative|positive|[×−±=]|\bms\b|centre of mass|proxy/i);
    }
    expect(Object.keys(MEANS).sort()).toEqual([...new Set(ALL.map((m) => m.id))].sort());
  });
  it("gives its value and its aim without a minus sign or milliseconds, whatever they are", () => {
    for (const m of ALL)
      for (const range of [m.range, m.rangeSideways].filter((r): r is NonNullable<typeof r> => !!r))
        for (const axis of ["forward", "sideways", undefined] as const)
          for (const value of [range.lo, range.hi, range.lo - 0.4 * Math.abs(range.lo || range.hi), range.hi + 0.4 * Math.abs(range.hi || range.lo), 0, -0.004, -0.5]) {
            const x = { id: m.id, unit: m.unit, decimals: m.decimals, value, range: { ...range, source: "", registryVersion: "" } as never, inRange: false, axis };
            for (const said of [friendlyValue(x), friendlyRange(x)]) expect(said, `${m.id} ${value}`).not.toMatch(/(^|[\s(])[-−]|\bms\b|stature|NaN/);
          }
  });
});

describe("the engine's own phrases", () => {
  const engine = readdirSync("src/engine").filter((f) => f.endsWith(".ts")).map((f) => readFileSync(`src/engine/${f}`, "utf8")).join("\n");
  it("said plainly on the screen are still the ones it writes", () => {
    // Punctuation may differ (a dash is already gone when they are read): compare the words.
    const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const all = words(engine);
    for (const [from] of PLAIN) expect(all.includes(words(from)), from).toBe(true);
  });
  it("for a moment and how it was found all have plain ones", () => {
    for (const key of SAMPLE_ORDER) {
      const s = sampleWithBaseline(key)!;
      for (const e of s.payload.events) {
        expect(EVENT_LABEL[e.type], e.type).toBeTruthy();
        if (e.method) expect(foundBy(e.method), e.method).not.toMatch(/proxy|threshold|\(no ball\)|not seen\)|velocity/);
      }
    }
  });
});
