// 1,000 people opening Aline in the same second (after `npm run build`):
//   npm run check:load
// The analysis runs on each person's own phone, so a crowd reaches the server only for pages, the
// files they load, the "is there a new release" question, the visit log and the written report.
// Each person here does what a real one does: opens the first page with everything it loads, goes to
// check a shot, opens a sample report, reports their visit twice, asks once for the release, and one
// in ten asks for a written report. Each has their own address, their own connections and keeps
// what they have already loaded, as a browser does.
//
// It runs against one `next start` on this machine, sharing its cores with the crowd. The live site
// is a harder target to slow down: its pages come from a CDN, not from one process. So the times are
// a floor, and what counts is that nobody is turned away and nothing breaks. Fails (exit 1) on any
// request that fails, any answer that isn't the right one, or a server that has stopped answering.
//
// PEOPLE=1000 and WITHIN=1 (seconds in which they arrive) can be changed. The database under the
// same crowd: scripts/db/load.mjs. Never point this at the live site.
import { spawn, execFileSync } from "node:child_process";
import http from "node:http";
import { generatedShot } from "../../tests/e2e/helpers.mjs";

const PEOPLE = Number(process.env.PEOPLE ?? 1000);
const WITHIN = Number(process.env.WITHIN ?? 1);
const port = Number(process.env.PORT ?? 3113);
const UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// The visit log does all its work but the last step: it prints the visit instead of storing it.
const server = spawn("npx", ["next", "start", "-p", String(port)], { stdio: ["ignore", "pipe", "pipe"], detached: true, env: { ...process.env, VISITS_PRINT: "1" } });
let visits = 0;
let complaints = "";
server.stdout.on("data", (d) => (visits += String(d).split("[align:visit]").length - 1));
server.stderr.on("data", (d) => (complaints += d));
const stop = () => { try { process.kill(-server.pid); } catch {} };
process.on("exit", stop);

const times = {};
const wrong = {};
let again = 0;
const fault = (kind, what) => (wrong[`${kind}: ${what}`] = (wrong[`${kind}: ${what}`] ?? 0) + 1);

/**
 * One request, timed. Answers with the body; a wrong status or a broken connection is written down.
 * A kept connection the server closed just as it was used again is asked for once more on a new one,
 * as every browser does. Files are asked for uncompressed: the CDN keeps them compressed, where this
 * one process would compress each of them again for every person.
 */
const ask = (agent, ip, kind, path, { method = "GET", body, headers = {}, want = 200 } = {}, at = performance.now()) =>
  new Promise((done) => {
    const req = http.request(
      { host: "127.0.0.1", port, path, method, agent, timeout: 60000, headers: { host: `localhost:${port}`, "user-agent": UA, "x-forwarded-for": ip, ...(body ? { "content-type": "application/json", "content-length": Buffer.byteLength(body) } : {}), ...headers } },
      (res) => {
        const parts = [];
        res.on("data", (d) => parts.push(d));
        res.on("end", () => {
          (times[kind] ??= []).push(performance.now() - at);
          if (res.statusCode !== want) fault(kind, `answered ${res.statusCode}, not ${want}`);
          done({ body: Buffer.concat(parts) });
        });
      },
    );
    req.on("timeout", () => req.destroy(new Error("no answer in 60 s")));
    req.on("error", (e) => {
      if (e.code === "ECONNRESET" && req.reusedSocket) return again++, done(ask(agent, ip, kind, path, { method, body, headers, want }, at));
      fault(kind, e.message);
      done({ body: Buffer.alloc(0) });
    });
    req.end(body);
  });

for (let i = 0; i < 60; i++) {
  if (await fetch(`http://localhost:${port}/`).then((r) => r.ok).catch(() => false)) break;
  await wait(250);
}

// What each page loads, read from the page itself (the same for everyone).
const PAGES = ["/", "/check", "/sample/valid_ffd"];
const loads = {};
for (const p of PAGES) {
  const html = await fetch(`http://localhost:${port}${p}`).then((r) => r.text());
  loads[p] = { title: /<title>([^<]+)/.exec(html)?.[1], files: [...new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map((m) => m[1]))] };
}
const { stored } = await generatedShot({});
const written = JSON.stringify({ audience: "player", payload: stored.payload });
const memory = () => {
  const tree = execFileSync("ps", ["-eo", "pgid=,rss="]).toString().trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number));
  return Math.round(tree.filter(([g]) => g === server.pid).reduce((n, [, kb]) => n + kb, 0) / 1024);
};

async function person(i) {
  // One connection each, as browsers keep with the live site (HTTP/2).
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  const ip = `10.${i >> 16}.${(i >> 8) & 255}.${i & 255}`;
  const have = new Set();
  await wait(Math.random() * WITHIN * 1000);
  const beacon = (paths) => JSON.stringify({ s: `load-session-${i}`, v: `load-visitor-${i}`, a: 20000, p: paths, e: paths.map((d, t) => ({ t: t * 900, k: "page", d })), l: "en", sc: "390x844" });
  const same = { origin: `http://localhost:${port}`, "sec-fetch-site": "same-origin" };
  const seen = [];
  for (const path of PAGES) {
    const { body } = await ask(agent, ip, "a page", path);
    if (!body.toString().includes(`<title>${loads[path].title}`)) fault("a page", "isn't the page asked for");
    const files = loads[path].files.filter((f) => !have.has(f));
    files.forEach((f) => have.add(f));
    await Promise.all(files.map((f) => ask(agent, ip, "a file a page loads", f)));
    seen.push(path);
    if (seen.length !== 2) await ask(agent, ip, "the visit log", "/api/visit", { method: "POST", body: beacon(seen), headers: same, want: 204 });
    await wait(200 + Math.random() * 1200);
  }
  const live = await ask(agent, ip, "is there a new release", "/api/version");
  if (!/"id":"\w/.test(live.body.toString())) fault("is there a new release", "no build in the answer");
  if (i % 10 === 0) {
    const r = await ask(agent, ip, "a written report", "/api/report", { method: "POST", body: written, headers: same });
    if (!r.body.toString().includes('"report"')) fault("a written report", "has no report in it");
  }
  agent.destroy();
}

const before = memory();
const t0 = performance.now();
await Promise.all(Array.from({ length: PEOPLE }, (_, i) => person(i + 1)));
const took = (performance.now() - t0) / 1000;
await wait(300);
const after = memory();

const at = (list, q) => list[Math.min(list.length - 1, Math.floor(q * list.length))];
const n = Object.values(times).reduce((s, l) => s + l.length, 0);
console.log(`${PEOPLE} people within ${WITHIN} s: ${n.toLocaleString("en")} requests in ${took.toFixed(1)} s (${Math.round(n / took).toLocaleString("en")} a second); memory ${before} MB, then ${after} MB${again ? `; ${again} asked again on a new connection` : ""}`);
for (const [kind, list] of Object.entries(times)) {
  list.sort((a, b) => a - b);
  console.log(`  ${kind.padEnd(24)} ${String(list.length).padStart(6)}   half within ${String(Math.round(at(list, 0.5))).padStart(5)} ms, 95 in 100 within ${String(Math.round(at(list, 0.95))).padStart(5)} ms, slowest ${Math.round(list.at(-1))} ms`);
}
if (visits !== PEOPLE * 2) fault("the visit log", `kept ${visits} of ${PEOPLE * 2} visits`);
if (/error|warn/i.test(complaints)) fault("the server", `complained: ${complaints.trim().split("\n")[0].slice(0, 160)}`);
if (!(await fetch(`http://localhost:${port}/check`).then((r) => r.ok).catch(() => false))) fault("the server", "doesn't answer afterwards");
stop();
const bad = Object.entries(wrong);
if (bad.length) {
  console.error(`Didn't hold:\n- ${bad.map(([k, c]) => `${k} (${c} times)`).join("\n- ")}`);
  process.exit(1);
}
console.log("Nobody was turned away.");
process.exit(0);
