import { describe, expect, it } from "vitest";
import { SAMPLE_ORDER, sampleAnalysis } from "@/lib/demo";
import { SAMPLES, SAMPLE_PREVIEW } from "@/lib/sample-names";

// The samples page groups each sample by the answer it gets. If the analysis ever answers one
// differently, the group it stands in would be wrong: this notices.
describe("the samples page", () => {
  const listed = SAMPLES.flatMap((g) => g.items.map((i) => i.key));

  it("lists every sample once, but the preview of something the app doesn't offer", () => {
    expect(new Set(listed).size).toBe(listed.length);
    expect([...listed, SAMPLE_PREVIEW].sort()).toEqual([...SAMPLE_ORDER].sort());
  });

  it("puts each sample under the kind of answer it really gets", () => {
    const statuses: Record<string, string[]> = { "A defence": ["valid"], "Another shot": ["invalid_for_requested_analysis"], "When Aline can't tell": ["uncertain_shot", "capture_failed"] };
    for (const g of SAMPLES) for (const { key } of g.items) expect([key, statuses[g.title]]).toEqual([key, expect.arrayContaining([sampleAnalysis(key)!.payload.analysis_status])]);
  });
});
