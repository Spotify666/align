// Accounts and coaching, walked against the account server's own software on this machine, with
// this repository's database rules: sign-in emails, access rules, files, account deletion.
//   npm run check:account        (needs Docker; builds the site against that server first)
// The live project is never touched. The walk itself: tests/e2e/account.mjs.
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = new URL("../../", import.meta.url).pathname;
const PORT = 3150, site = `http://localhost:${PORT}`;
const CLI = "supabase@3.8.0";
const LEAVE_OUT = "studio,logflare,vector,imgproxy,postgres-meta,realtime";
const work = mkdtempSync(join(tmpdir(), "aline-account-"));
cpSync(join(root, "supabase"), join(work, "supabase"), { recursive: true });
const config = join(work, "supabase/config.toml");
// A name of its own, and sign-in emails that may lead back to this machine's site.
writeFileSync(config, readFileSync(config, "utf8").replace(/^project_id.*$/m, 'project_id = "aline-account-check"'));
appendFileSync(config, `\n[auth]\nsite_url = "${site}"\nadditional_redirect_urls = ["${site}/**"]\n[auth.rate_limit]\nemail_sent = 1000\n[auth.email]\nmax_frequency = "1s"\n`);

const cli = (...args) => execFileSync("npx", ["--yes", CLI, ...args], { cwd: work, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 1e8 });
let server, code = 1;
try {
  cli("start", "-x", LEAVE_OUT);
  const env = Object.fromEntries([...cli("status", "-o", "env").matchAll(/^(\w+)="?([^"\n]*)"?$/gm)].map((m) => [m[1], m[2]]));
  // The daily clean-up calls the live project's address: not from here.
  execFileSync("psql", [env.DB_URL, "-qc", "select cron.unschedule(jobname) from cron.job"], { stdio: ["ignore", "ignore", "inherit"] });
  const vars = { ...process.env, NEXT_PUBLIC_SUPABASE_URL: env.API_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: env.PUBLISHABLE_KEY };
  execFileSync("npm", ["run", "build"], { cwd: root, env: vars, stdio: ["ignore", "ignore", "inherit"] });
  server = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: root, env: vars, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((ready, fail) => {
    server.stdout.on("data", (d) => /Ready/.test(d) && ready());
    server.on("exit", () => fail(new Error(`the site didn't start: is something else on port ${PORT}?`)));
  });
  code = await new Promise((done) => spawn("node", ["tests/e2e/account.mjs", site, env.API_URL, env.MAILPIT_URL, env.DB_URL], { cwd: root, stdio: "inherit" }).on("exit", (c) => done(c ?? 1)));
} finally {
  server?.removeAllListeners("exit").kill();
  try { cli("stop", "--no-backup"); } catch { /* it never started */ }
  rmSync(work, { recursive: true, force: true });
}
process.exit(code);
