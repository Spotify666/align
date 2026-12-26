// How the database holds up when 1,000 people use the app at once, on a throwaway local Postgres:
//   node scripts/db/load.mjs -h /tmp -p 54329 -U postgres
// Creates and drops the database "load_check": the real migrations (tables, indexes, access rules),
// filled with 1,000 players' and 100 coaches' data (load/fill.sql). Then plays the app's own calls
// (load/flows.mjs) through a pool of ten connections, as the hosted database's API does, and says
// how long one takes and how long the last of 1,000 people asking at the same instant would wait.
// Fails (exit 1) when that is more than 3 s: the hosted database gives up on a signed-out call then.
// Local numbers: a small hosted database has less machine under it than this one.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FLOWS } from "./load/flows.mjs";

const where = process.argv.slice(2);
if (!where.length) throw new Error("say which server: node scripts/db/load.mjs -h /tmp -p 54329 -U postgres");
const root = new URL("../../", import.meta.url).pathname;
const db = "load_check";
const psql = (...args) => execFileSync("psql", [...where, "-v", "ON_ERROR_STOP=1", "-q", ...args], { stdio: ["ignore", "pipe", "inherit"] }).toString();
const MIGRATIONS = ["20261001000100_core_schema", "20261001000200_security", "20261006000100_shot_profiles", "20261007000100_visits", "20261007000300_visits_overview", "20261114000100_reference_library", "20261114000200_coach_workspace", "20261114000300_guardian_consent", "20261114000400_foreign_key_indexes", "20261126000100_visits_overview_cached", "20261225000200_sharing_rule_once", "20261225000300_visits_kept_180_days"];
const PEOPLE = 1000;
const POOL = 10;
const LONGEST = 3;

psql("-c", `drop database if exists ${db}`, "-c", `create database ${db}`);
const inDb = (...args) => psql("-d", db, ...args);
inDb("-f", `${root}scripts/db/supabase-stub.sql`);
// The visits migration makes its own list of admins; the timed jobs belong to the host.
inDb("-c", "drop function public.is_site_admin(); drop table public.site_admins; create schema cron; create function cron.schedule(text, text, text) returns bigint language sql as 'select 1::bigint'");
for (const m of MIGRATIONS) {
  const sql = execFileSync("sed", ["s/^create extension if not exists pg_cron;$//", `${root}supabase/migrations/${m}.sql`]).toString();
  const f = join(mkdtempSync(join(tmpdir(), "load-")), "m.sql");
  writeFileSync(f, sql);
  inDb("-f", f);
}
const t0 = Date.now();
inDb("-f", `${root}scripts/db/load/fill.sql`);
console.log(`filled in ${Math.round((Date.now() - t0) / 1000)} s: ${inDb("-Atc", "select format('%s shots, %s measures, %s log lines, %s visits', (select count(*) from analyses), (select count(*) from metric_values), (select count(*) from audit_log), (select count(*) from visits))").trim()}`);

const only = process.env.FLOWS && new RegExp(process.env.FLOWS);
const slow = [];
for (const [name, sql] of Object.entries(FLOWS).filter(([n]) => !only || only.test(n))) {
  const f = join(mkdtempSync(join(tmpdir(), "load-")), "flow.sql");
  writeFileSync(f, sql);
  const r = spawnSync("pgbench", [...where, "-n", "-c", POOL, "-j", 2, "-T", process.env.SECONDS ?? 4, "-f", f, db].map(String), { encoding: "utf8" });
  const tps = Number(/tps = ([\d.]+)/.exec(r.stdout)?.[1]);
  if (r.status || !tps) {
    slow.push(`${name}: ${r.stderr.trim().split("\n").slice(-3).join(" ")}`);
    continue;
  }
  const last = PEOPLE / tps;
  console.log(`${name.padEnd(46)} ${(1000 * POOL / tps).toFixed(1).padStart(7)} ms each   last of 1,000 after ${last.toFixed(2)} s`);
  if (last > LONGEST) slow.push(`${name}: the last of 1,000 waits ${last.toFixed(1)} s`);
}
if (!process.env.KEEP) psql("-c", `drop database ${db}`);
if (slow.length) {
  console.error(`Too slow, or failed:\n- ${slow.join("\n- ")}`);
  process.exit(1);
}
console.log("Holds.");
