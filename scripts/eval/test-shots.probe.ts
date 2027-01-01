// Real shots a batter checked and answered for ("How often is Aline right?" on Your shots), run
// through the engine as it is now: what they said it was, what Aline said then, what it says today.
//   TEST_SHOTS=eval-media/a.txt,eval-media/b.txt npx vitest run --config scripts/eval/vitest.config.ts scripts/eval/test-shots.probe.ts
// It tells how often the name is right. It can't say whether the moments or the measures are
// (that needs the labelled clips, dataset/README.md).
import { readFileSync, writeFileSync } from "node:fs";
import { it } from "vitest";
import { analyze } from "@/engine/analyze";
import { analyzeUnchosen } from "@/engine/identify";
import { readTestShots, saidShot, scoreOf } from "@/lib/test-shots";

it("test shots", async () => {
  const files = (process.env.TEST_SHOTS ?? "").split(",").filter(Boolean);
  if (!files.length) return console.log("Set TEST_SHOTS to the files to read.");
  const count = { right: 0, wrong: 0, unsure: 0 };
  const rows = ["file | played | said then | says now | reason | score | view | hand | fps | ball | bat"];
  for (const [f, path] of files.entries())
    for (const s of await readTestShots(readFileSync(path, "utf8"))) {
      const opts = { analysisId: s.obs.id, createdAt: "2026-01-01T00:00:00.000Z" };
      const p = s.named ? analyze(s.obs, opts) : analyzeUnchosen(s.obs, opts).payload;
      const score = scoreOf(p, s.played);
      count[score]++;
      rows.push([f + 1, s.played, s.said ?? "can't tell", saidShot(p) ?? "can't tell", p.status_reason, score, s.obs.camera.view, s.obs.athlete.handedness, s.obs.media.fps, s.obs.ball.source, s.obs.bat.source].join(" | "));
    }
  rows.push(`Right ${count.right}, wrong ${count.wrong}, couldn't tell ${count.unsure}.`);
  if (process.env.OUT) writeFileSync(process.env.OUT, rows.join("\n") + "\n");
  console.log(rows.join("\n"));
});
