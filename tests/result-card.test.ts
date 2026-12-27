import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { positionGraded } from "@/engine/present";
import { plainSummary } from "@/engine/summary";
import { CARD, layCard, wrapped, type TypeRole } from "@/components/report/result-card";
import { AGE_VIEWS, readingFor } from "@/lib/age-view";
import { answerAsText, named } from "@/lib/answer-words";
import { analyze } from "@/engine/analyze";
import { FIXTURE_SPECS, fixture } from "@/engine/fixtures";
import { SAMPLE_ORDER, sampleAnalysis } from "@/lib/demo";
import { forDisplay } from "@/lib/display-text";

// The picture someone sends of a result: everything on it must fit, whatever the answer and whoever
// it is worded for, and nothing of the person may be in it but a drawing.

// Wider than the app's letters are on average, so what fits here fits there.
const SIZE: Record<TypeRole, number> = { verdict: 84, said: 40, fix: 40, word: 34, small: 30 };
const measure = (s: string, as: TypeRole) => s.length * SIZE[as] * 0.54;

// Every sample, and the engine's own test cases for the answers no sample gives.
const answers = [
  ...SAMPLE_ORDER.map((key) => ({ key, ...sampleAnalysis(key)! })),
  ...FIXTURE_SPECS.map(({ key }) => ({ key: `${key} (test case)`, obs: fixture(key), payload: analyze(fixture(key), { analysisId: key, createdAt: "2026-01-01T00:00:00.000Z" }) })),
];
const results = answers.flatMap(({ key, obs, payload }) => {
  const p = forDisplay(payload);
  if (p.analysis_status !== "valid" && !positionGraded(p)) return [];
  return AGE_VIEWS.map((v) => ({ name: `${key}, ${v.label}`, sum: plainSummary(p, { mediaKind: obs.media.kind, level: readingFor(v.id, null) }) }));
});

describe("a result as a picture to send", () => {
  it("covers enough answers to mean something", () => expect(results.length).toBeGreaterThan(20));

  it.each(results.map((r) => [r.name, r] as const))("%s: everything fits", (_, { sum }) => {
    const { figure, writing } = layCard(sum.verdict, sum.lines, measure);
    expect(figure.h).toBeGreaterThanOrEqual(420);
    for (const w of writing) {
      expect(w.x + measure(w.text, w.as), w.text).toBeLessThanOrEqual(CARD.w - CARD.edge + 1);
      expect(w.y, w.text).toBeGreaterThan(figure.y + figure.h);
      expect(w.y, w.text).toBeLessThan(CARD.h - 90); // above the line with the address
    }
    // The one thing to fix is never what gives way for room.
    const fix = sum.lines.find((l) => l.kind === "fix");
    if (fix) expect(writing.filter((w) => w.as === "fix").map((w) => w.text).join(" ")).toBe(fix.text);
  });

  it("breaks between words and loses none", () => {
    const text = "Get your head over your front foot as the ball arrives, not after it";
    const lines = wrapped(text, 300, (s) => s.length * 20);
    expect(lines.join(" ")).toBe(text);
    for (const l of lines) expect(l.length * 20).toBeLessThanOrEqual(300);
  });

  it("the words to paste are the report's own", () => {
    const { sum } = results[0]!;
    const text = answerAsText(sum.verdict, sum.lines, "https://example.org");
    expect(text.split("\n")).toHaveLength(sum.lines.length + 2);
    expect(text.startsWith(sum.verdict)).toBe(true);
    for (const l of sum.lines) expect(text).toContain(named(l).text);
    expect(text).not.toMatch(/Remember: Remember/);
  });

  it("is drawn, never a photo: it has no way to reach the clip or its kept pictures", () => {
    const source = readFileSync(new URL("../src/components/report/result-card.ts", import.meta.url), "utf8");
    expect(source).toMatch(/picture: null/);
    expect(source).not.toMatch(/keyframes|videoUrl|getKeyframes|sessionMedia/);
  });
});
