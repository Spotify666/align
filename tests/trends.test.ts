// What the Progress page draws, and the batter's own usual: never two camera positions on one chart,
// never a usual from too few shots, one rule for which shots it is made from.
import { describe, expect, it } from "vitest";
import { analyze } from "@/engine/analyze";
import { baselineSeries } from "@/engine/fixtures";
import type { Metric } from "@/engine/types";
import { demoTrends } from "@/lib/demo-trends";
import type { StoredAnalysis } from "@/lib/store";
import { FOLLOWED, SHOWN, trends, trendShot, type TrendShot } from "@/lib/trends";
import { confirmed, usualFrom, USUAL_NEEDS } from "@/lib/usual";

const head = (value: number, axis: "forward" | "sideways" = "forward"): Metric => ({ id: "line_head", name: "Head over front foot", unit: "× stature", value, status: "measured", range: { lo: -0.03, hi: 0.16 }, inRange: value >= -0.03, axis, decimals: 2 }) as unknown as Metric;
const shot = (i: number, m: Metric[]): TrendShot => ({ id: `s${i}`, date: new Date(Date.UTC(2026, 9, 1 + i)).toISOString(), metrics: m });

describe("a measure over time", () => {
  it("needs two readings, and keeps the latest ones when there are many", () => {
    expect(trends([shot(1, [head(0.02)])], "front_foot_defence", null)).toEqual([]);
    const many = Array.from({ length: SHOWN + 7 }, (_, i) => shot(i, [head(i / 100)]));
    const [t] = trends(many, "front_foot_defence", null);
    expect(t!.points).toHaveLength(SHOWN);
    expect(t!.points.at(-1)!.id).toBe(`s${SHOWN + 6}`);
  });

  it("follows the latest shot's camera position: a line read sideways is never drawn beside one read forward", () => {
    const mixed = [shot(1, [head(0.1)]), shot(2, [head(0.02, "sideways")]), shot(3, [head(0.12)]), shot(4, [head(0.03, "sideways")])];
    const [t] = trends(mixed, "front_foot_defence", null);
    expect(t!.points.map((p) => p.id)).toEqual(["s2", "s4"]);
  });

  it("shows no usual made from both positions, and none before there are enough shots", () => {
    const usual = { established: true, metrics: { line_head: { mean: 0.05, sd: 0.02 } } } as unknown as Parameters<typeof trends>[2];
    const same = [shot(1, [head(0.1)]), shot(2, [head(0.02)])];
    expect(trends(same, "front_foot_defence", usual)[0]!.usual).toEqual([expect.closeTo(0.03, 6), expect.closeTo(0.07, 6)]);
    expect(trends([shot(0, [head(0.02, "sideways")]), ...same], "front_foot_defence", usual)[0]!.usual).toBeNull();
    expect(trends(same, "front_foot_defence", { ...usual!, established: false })[0]!.usual).toBeNull();
  });

  it("leaves out what wasn't measured instead of drawing it as zero", () => {
    const none = { ...head(0), value: null, status: "not_measured" } as unknown as Metric;
    const [t] = trends([shot(1, [head(0.1)]), shot(2, [none]), shot(3, [head(0.12)])], "front_foot_defence", null);
    expect(t!.points.map((p) => p.metric.value)).toEqual([0.1, 0.12]);
  });

  it("sends a page only the measures it follows, and the example has several", () => {
    expect(trendShot("a", "2026-10-01", [head(0.1), { ...head(1), id: "not_followed" }]).metrics.map((m) => m.id)).toEqual(["line_head"]);
    const demo = demoTrends();
    expect(demo.trends.length).toBeGreaterThan(3);
    for (const t of demo.trends) expect(FOLLOWED.front_foot_defence).toContain(t.id);
  });
});

describe("the batter's own usual", () => {
  const kept = baselineSeries(8).map((o, i) => {
    const at = new Date(Date.UTC(2026, 9, 1 + i)).toISOString();
    return { id: `k${i}`, createdAt: at, recordedAt: at, payload: analyze(o, { analysisId: `k${i}`, createdAt: at }), title: "", notes: "", tags: [], representative: false, cloud: null } as unknown as StoredAnalysis;
  });

  it("is made from confirmed shots of one kind, newest first", () => {
    const other = { ...kept[0]!, id: "x", payload: { ...kept[0]!.payload, analysis_status: "uncertain_shot" } } as StoredAnalysis;
    const back = { ...kept[1]!, id: "b", payload: { ...kept[1]!.payload, requested_shot: "back_foot_defence" } } as StoredAnalysis;
    expect(confirmed([other, back, ...kept], "front_foot_defence").map((a) => a.id)).toEqual([...kept].reverse().map((a) => a.id));
    expect(confirmed([other, back, ...kept], "back_foot_defence").map((a) => a.id)).toEqual(["b"]);
  });

  it("uses the shots they marked for it once there are enough of those, else the latest", () => {
    const latest = confirmed(kept, "front_foot_defence");
    const mark = (n: number) => latest.map((a, i) => ({ ...a, representative: i >= latest.length - n }));
    expect(usualFrom(mark(USUAL_NEEDS))).toMatchObject({ established: true });
    const ids = (b: ReturnType<typeof usualFrom>) => JSON.stringify(b.metrics.line_head);
    expect(ids(usualFrom(mark(USUAL_NEEDS)))).toBe(ids(usualFrom(latest.slice(-USUAL_NEEDS))));
    expect(ids(usualFrom(mark(USUAL_NEEDS - 1)))).toBe(ids(usualFrom(latest)));
  });

  it("says nothing before there are enough", () => {
    expect(usualFrom(confirmed(kept, "front_foot_defence").slice(0, USUAL_NEEDS - 1)).established).toBe(false);
  });
});
