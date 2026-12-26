import { describe, expect, it } from "vitest";
import { SAMPLE_ORDER, sampleAnalysis } from "@/lib/demo";
import { reportOnPaper } from "@/lib/report-paper";
import { calledLeft, ownTitle, shotDay, shotWords } from "@/lib/shot-words";
import { AGE_BANDS, type LocalProfile, type StoredAnalysis } from "@/lib/store";

// A saved shot in one line on Home and in the list: short, the thing worth knowing, and never a number.

const stored = (key: string, title = ""): StoredAnalysis => {
  const { payload } = sampleAnalysis(key)!;
  return { id: key, createdAt: payload.created_at, recordedAt: payload.created_at, payload, title, notes: "", tags: [], representative: false, cloud: null };
};
const profile = (ageBand: LocalProfile["ageBand"], level: LocalProfile["level"]) => ({ ageBand, level }) as LocalProfile;

describe("a saved shot in a list", () => {
  it.each(SAMPLE_ORDER)("%s reads in a few words, without numbers, for every age and level", (key) => {
    for (const age of [null, ...AGE_BANDS.map((b) => b.id)])
      for (const level of [null, "beginner", "amateur", "professional"] as const) {
        const words = shotWords(stored(key), profile(age, level));
        expect(words.length, words).toBeGreaterThan(8);
        expect(words, `${age} ${level}`).not.toMatch(/%|°|\d ?m\/s|you:/);
        expect(words.split(/\s+/).length, words).toBeLessThanOrEqual(26);
      }
  });

  it("says what to fix when there is something to fix", () => {
    expect(shotWords(stored("valid_ffd"), profile("adult", null))).toBe("Get your head over your front foot.");
  });

  it("never calls someone left-handed who said they bat right-handed", () => {
    expect(calledLeft("left", "right")).toBe(false);
    expect(calledLeft("left", "left")).toBe(true);
    // A sample, or a player's shot read by their coach: nobody here to have said.
    expect(calledLeft("left", null)).toBe(true);
    for (const said of ["left", "right", null] as const) expect(calledLeft("right", said)).toBe(false);
  });

  it("goes by the day it was filmed, on paper too, however late it was checked", () => {
    const { payload } = stored("valid_ffd");
    const filmed = "2026-03-04T12:00:00.000Z";
    expect(shotDay(payload.created_at, filmed)).toMatch(/2026/);
    expect(shotDay(payload.created_at, filmed)).toBe(shotDay(filmed));
    expect(shotDay(payload.created_at, filmed)).not.toBe(shotDay(payload.created_at));
    const paper = (when?: string) => reportOnPaper(payload, { age: "adult", level: "plain", mediaKind: "video", filmed: when }).day;
    expect(paper(filmed)).toBe(shotDay(filmed));
    // A sample was never filmed: the day it was checked.
    expect(paper()).toBe(shotDay(payload.created_at));
  });

  it("a name the batter gave is theirs; the shot's own name isn't one", () => {
    expect(ownTitle(stored("valid_ffd", "Nets"))).toBe("Nets");
    expect(ownTitle(stored("valid_ffd", "Front-foot defence"))).toBeNull();
    expect(ownTitle(stored("valid_ffd"))).toBeNull();
  });
});
