import { describe, expect, it } from "vitest";
import { analyze } from "@/engine/analyze";
import { encodeTracks } from "@/engine/tracks-codec";
import type { AnalysisPayload } from "@/engine/types";
import { sampleAnalysis } from "@/lib/demo";
import { shotWords } from "@/lib/shot-words";
import type { LocalProfile, StoredAnalysis } from "@/lib/store";
import { deniedBy, packTestShots, PLAYED, readTestShots, saidShot, scoreOf, tally, type Played } from "@/lib/test-shots";
import { confirmed } from "@/lib/usual";

// "Did Aline name the right shot?": what each answer counts as, what it does to the batter's own
// pages, and that the file made from the answers says nothing about who or when.

const at = "2026-12-30T10:00:00.000Z";
const shot = (key: string, played?: Played, id = key): StoredAnalysis => ({
  id, createdAt: at, recordedAt: at, payload: sampleAnalysis(key)!.payload, title: "Nets with Ravi", notes: "private words", tags: ["spin"], representative: false, cloud: null, ...(played ? { played } : {}),
});

describe("was Aline right", () => {
  it.each([
    ["valid_ffd", "front_foot_defence"],
    ["valid_bfd", "back_foot_defence"],
    ["drive", "front_foot_drive"],
    ["occluded", null],
    ["capture_failed", null],
  ] as const)("%s said %s", (key, said) => expect(saidShot(sampleAnalysis(key)!.payload)).toBe(said));

  it("counts a shot it couldn't tell as that, whatever it was, never as right or wrong", () => {
    for (const { id } of PLAYED) expect(scoreOf(shot("occluded").payload, id)).toBe("unsure");
    expect(tally([shot("valid_ffd", "front_foot_defence"), shot("valid_ffd", "front_foot_drive"), shot("drive", "front_foot_drive"), shot("occluded", "pull"), shot("valid_bfd")])).toEqual({ right: 2, wrong: 1, unsure: 1, answered: 4 });
  });

  it("keeps a shot they say was another one out of their usual, and gives no advice for it", () => {
    const [good, denied, silent] = [shot("valid_ffd", "front_foot_defence", "a"), shot("valid_ffd", "cut", "b"), shot("valid_ffd", undefined, "c")];
    expect(confirmed([good, denied, silent], "front_foot_defence").map((a) => a.id)).toEqual(["a", "c"]);
    expect(deniedBy(denied)).toBe(true);
    expect(shotWords(denied, { ageBand: null, level: null } as LocalProfile)).toBe("You said it was a cut.");
    expect(shotWords(good, { ageBand: null, level: null } as LocalProfile)).toBe(shotWords(silent, { ageBand: null, level: null } as LocalProfile));
  });
});

describe("the file of test shots", () => {
  const rows = async () => Promise.all([["valid_ffd", "front_foot_defence"], ["drive", "front_foot_drive"], ["occluded", undefined]].map(async ([key, played]) => {
    const { obs } = sampleAnalysis(key!)!;
    return { shot: shot(key!, played as Played | undefined), tracks: await encodeTracks({ ...obs, id: "4f0c-own-id", label: "Ravi", athlete: { ...obs.athlete, heightCm: 171 } }) };
  }));

  it("holds the answered ones, and gives the engine the same movement back", async () => {
    const back = await readTestShots(await packTestShots(await rows()));
    expect(back.map((s) => [s.played, s.said])).toEqual([["front_foot_defence", "front_foot_defence"], ["front_foot_drive", "front_foot_drive"]]);
    const again: AnalysisPayload = analyze(back[0]!.obs, { analysisId: "x", createdAt: at });
    expect(saidShot(again)).toBe("front_foot_defence");
  });

  it("says nothing about who or when", async () => {
    const text = await packTestShots(await rows());
    const back = await readTestShots(text);
    for (const words of [text, JSON.stringify(back)]) expect(words).not.toMatch(/Ravi|private words|spin|own-id|2026-12-30/);
    expect(back.map((s) => s.obs.athlete.heightCm)).toEqual([null, null]);
  });

  it("refuses anything else", async () => {
    await expect(readTestShots("{}")).rejects.toThrow();
    await expect(readTestShots('{"schema":"aline.test-shots/1","shots":[{"played":"six","tracks":""}]}')).rejects.toThrow();
  });
});
