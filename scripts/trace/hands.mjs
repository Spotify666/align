// Draws the bat, gloves and forearms of the landing page's tracing from the solved hold
// (scripts/trace/hand-steps.ts), into the tracing's own file as `hands`, a list of steps per frame:
//   node scripts/trace/hands.mjs
// Run it after scripts/trace/hold.py, then scripts/trace/still.py.
import { readFileSync, writeFileSync } from "node:fs";
import { createJiti } from "jiti";
const root = new URL("../../", import.meta.url).pathname;
const jiti = createJiti(import.meta.url, { alias: { "@": `${root}src` } });
const { handSteps } = await jiti.import("./hand-steps.ts");
const file = `${root}public/art/front-foot-defence.json`;
const traced = JSON.parse(readFileSync(file, "utf8"));
const hold = JSON.parse(readFileSync(`${root}public/art/motion-ffd-hold.json`, "utf8"));
const last = hold.frames.at(-1).frame;
// The tracing runs one frame past the hold: the batter stands still there, so the last hold serves.
traced.hands = traced.paths.map((_, i) => handSteps(hold.frames.find((f) => f.frame === Math.min(traced.first + i * traced.step, last))));
writeFileSync(file, JSON.stringify(traced));
console.log(`${traced.hands.length} frames, ${Math.round(JSON.stringify(traced.hands).length / 1024)} KB of steps`);
