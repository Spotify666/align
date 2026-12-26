#!/usr/bin/env bash
# Checks the migrations' access rules on a throwaway local Postgres:
#   scripts/db/check-rls.sh [--rollback] <psql connection args...>
# e.g. scripts/db/check-rls.sh -h /tmp -p 54329 -U postgres
# --rollback: afterwards, runs supabase/rollback/*.down.sql newest first, checks what is left
# (rollback-check.sql), then applies the migrations again (rolling forward works too).
# Creates and drops the databases "rls_check" and "visits_check". Needs psql and a server you may
# create databases on.
# Applies the core schema and its access rules, the reference library, the coach workspace and
# the guardian rule for players under 18, and the sharing rule worked out once per request
# (retention is left out: it needs pg_cron), then runs each check file.
set -euo pipefail
rollback=0
if [ "${1:-}" = "--rollback" ]; then rollback=1; shift; fi
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
run() { psql "$@" -v ON_ERROR_STOP=1 -q; }
run "$@" -c "drop database if exists rls_check" -c "create database rls_check"
run "$@" -d rls_check -f "$here/supabase-stub.sql"
for m in 20261001000100_core_schema 20261001000200_security 20261114000100_reference_library 20261114000200_coach_workspace 20261114000300_guardian_consent 20261114000400_foreign_key_indexes 20261225000200_sharing_rule_once; do
  run "$@" -d rls_check -f "$root/supabase/migrations/$m.sql"
done
for c in reference-rls coach-rls guardian-rls viewable-check; do
  run "$@" -d rls_check -f "$here/$c.sql"
done
if [ "$rollback" = 1 ]; then
  for m in 20261225000200_sharing_rule_once 20261114000300_guardian_consent 20261114000200_coach_workspace 20261114000100_reference_library; do
    run "$@" -d rls_check -f "$root/supabase/rollback/$m.down.sql"
  done
  run "$@" -d rls_check -f "$here/rollback-check.sql"
  for m in 20261114000100_reference_library 20261114000200_coach_workspace 20261114000300_guardian_consent 20261114000400_foreign_key_indexes 20261225000200_sharing_rule_once; do
    run "$@" -d rls_check -f "$root/supabase/migrations/$m.sql"
  done
  echo "rolled forward again: ok"
fi
run "$@" -c "drop database rls_check"

# The visitor log, on its own: its first migration makes its own list of admins, and the host's
# timer is stood in for by a table.
run "$@" -c "drop database if exists visits_check" -c "create database visits_check"
run "$@" -d visits_check -f "$here/supabase-stub.sql"
run "$@" -d visits_check -c "drop function public.is_site_admin(); drop table public.site_admins; create schema cron; create table cron.jobs (name text primary key, schedule text, command text); create function cron.schedule(text, text, text) returns bigint language sql as 'insert into cron.jobs values (\$1, \$2, \$3); select 1::bigint'; create function cron.unschedule(text) returns boolean language sql as 'delete from cron.jobs where name = \$1; select true'"
visits="20261007000100_visits 20261007000300_visits_overview 20261126000100_visits_overview_cached 20261225000300_visits_kept_180_days"
for m in $visits; do sed 's/^create extension if not exists pg_cron;$//' "$root/supabase/migrations/$m.sql" | run "$@" -d visits_check -f - > /dev/null; done
run "$@" -d visits_check -f "$here/visits-check.sql"
if [ "$rollback" = 1 ]; then
  for m in 20261225000300_visits_kept_180_days 20261126000100_visits_overview_cached; do run "$@" -d visits_check -f "$root/supabase/rollback/$m.down.sql" > /dev/null; done
  test "$(psql "$@" -d visits_check -Atc 'select count(*) from cron.jobs')" = 0
  echo "visitor log rolled back: ok"
fi
run "$@" -c "drop database visits_check"
