// Works out the shots Aline plays, once, here (scripts/motion/examples.ts), and keeps them for the app to read:
//   node scripts/motion/examples.mjs
// - src/engine/fixtures/examples.json: the example front-foot defence, back-foot defence and drive;
// - src/lib/motion/filmed.json: the owner's own front-foot defence, as filmed (scripts/motion/filmed).
import { writeFileSync } from "node:fs";
import { createJiti } from "jiti";
const root = new URL("../../", import.meta.url).pathname;
const jiti = createJiti(import.meta.url, { alias: { "@": `${root}src` } });
const { backFoot, drive, frontFoot, real } = await jiti.import("./examples.ts");
const { poseAt } = await jiti.import("../../src/lib/motion/fit.ts");
const { reader } = await jiti.import("../../src/engine/fixtures/kept.ts");

const EVERY = 0.025; // seconds between kept poses; the app joins them with a smooth curve
const UNIT = 0.0005; // body heights
const BATTER = 175; // centimetres, for what is printed

/** The bat at its highest before the ball, and the foot that steps back on the ground. */
function moments(at, from, contact) {
  const times = Array.from({ length: Math.round((contact - from) / 0.005) + 1 }, (_, i) => from + i * 0.005);
  const top = times.reduce((a, b) => (at(b).bat_toe[1] > at(a).bat_toe[1] ? b : a));
  const far = (s) => Math.hypot(...[0, 2].map((k) => at(contact)[`${s}_ankle`][k] - at(from)[`${s}_ankle`][k]));
  const side = far("front") >= far("back") ? "front" : "back";
  // The whole foot: its heel and its toe where they are when the ball is met.
  const up = (t) => Math.max(...["heel", "foot"].map((k) => at(t)[`${side}_${k}`][1] - at(contact)[`${side}_${k}`][1]));
  const highest = times.reduce((a, b) => (up(b) > up(a) ? b : a));
  const down = times.find((t) => t > highest && up(t) < 0.006) ?? contact;
  const r = (t) => Math.round(t * 1000) / 1000;
  return { backlift_top: r(top), foot_down: r(down), contact: r(contact) };
}

function keep(file, about, shots) {
  const parts = Object.keys(shots[0].at(shots[0].from)).sort((a, b) => Number(a.startsWith("bat")) - Number(b.startsWith("bat")) || a.localeCompare(b));
  const kept = { every: EVERY, unit: UNIT, parts, shots: {} };
  for (const s of shots) {
    const n = Math.floor((s.to - s.from) / EVERY + 1e-6) + 1;
    kept.shots[s.id] = { ...(s.from ? { from: s.from } : {}), moments: moments(s.at, s.from, s.contact), poses: Array.from({ length: n }, (_, i) => s.at(s.from + i * EVERY)).map((p) => parts.flatMap((k) => p[k].map((x) => Math.round(x / UNIT)))) };
    // Read back, between the kept poses too: how far off is it?
    const read = reader(kept, s.id);
    let [worst, where] = [0, ""];
    for (let t = s.from; t <= s.from + (n - 1) * EVERY; t += EVERY / 4) for (const k of parts) {
      if (k === "bat_face") continue;
      const off = Math.hypot(...[0, 1, 2].map((x) => read(t)[k][x] - s.at(t)[k][x])) * BATTER;
      if (off > worst) [worst, where] = [off, `${k} at ${t.toFixed(2)} s`];
    }
    console.log(`${s.id}: ${n} poses, ${JSON.stringify(kept.shots[s.id].moments)}, read back within ${worst.toFixed(2)} cm (${where})`);
  }
  // One pose a line, so a change can be read.
  const lines = Object.entries(kept.shots).map(([k, { poses, ...rest }]) => `  "${k}": ${JSON.stringify(rest).slice(0, -1)}, "poses": [\n${poses.map((p) => `   ${JSON.stringify(p)}`).join(",\n")}\n  ]}`);
  writeFileSync(`${root}${file}`, `{\n "about": ${JSON.stringify(about)},\n "every": ${EVERY},\n "unit": ${UNIT},\n "parts": ${JSON.stringify(parts)},\n "shots": {\n${lines.join(",\n")}\n }\n}\n`);
}

const example = (make) => {
  const { shot, contact, every, poses } = make();
  // Worked out finer than it is kept, and read between by the same smooth curve.
  const fine = { every, unit: 1, parts: Object.keys(poses[0]), shots: { x: { moments: {}, poses: poses.map((p) => Object.values(p).flat()) } } };
  return { id: shot, contact, from: 0, to: (poses.length - 1) * every, at: reader(fine, "x") };
};
keep("src/engine/fixtures/examples.json", "Made by scripts/motion/examples.mjs from the owner's own filmed movement. Do not edit.", [example(frontFoot), example(backFoot), example(drive)]);
keep("src/lib/motion/filmed.json", "The owner's own front-foot defence, as filmed. Made by scripts/motion/examples.mjs. Do not edit.", [
  { id: "front_foot_defence", contact: real.take.events.contact, from: real.times[0], to: real.times.at(-1), at: (t) => poseAt(real, t).pose },
]);
