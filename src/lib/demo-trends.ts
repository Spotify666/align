// The example on the Progress page: nine front-foot defences from the engine's own generator, run
// through the real analysis while the site is built, so a phone only receives the numbers.
import { analyze } from "@/engine/analyze";
import { buildBaseline } from "@/engine/baseline";
import { baselineSeries } from "@/engine/fixtures";
import { trends, trendShot, type Trend } from "./trends";

export function demoTrends(): { count: number; trends: Trend[] } {
  const shots = baselineSeries(9).map((o, i) => {
    const date = new Date(Date.UTC(2026, 8, 3 + i * 3, 17)).toISOString();
    return { date, payload: analyze(o, { analysisId: `demo_${i}`, createdAt: date }) };
  });
  const usual = buildBaseline(shots.map((s) => s.payload), { version: 1, createdAt: shots.at(-1)!.date });
  return { count: shots.length, trends: trends(shots.map((s, i) => trendShot(`demo_${i}`, s.date, s.payload.metrics)), "front_foot_defence", usual) };
}
