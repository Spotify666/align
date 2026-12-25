-- The visitor log keeps a visit for 180 days and no longer (migration 20261225000300), and the job
-- that removes them runs once a day and belongs to the host alone. Run by scripts/db/check-rls.sh
-- in a database of its own, with the host's timer stood in for by a table.
insert into public.visits (session_id, visitor_id, started_at) select 's' || d, 'v', now() - make_interval(days => d) from unnest(array[0, 1, 179, 181, 400]) d;
do $$
declare
  gone bigint := private.visits_forget();
begin
  if gone <> 2 then raise exception 'visits: % removed, expected the 2 older than 180 days', gone; end if;
  if (select array_agg(session_id order by session_id) from public.visits) <> array['s0', 's1', 's179'] then raise exception 'visits: the wrong ones were kept'; end if;
  if private.visits_forget() <> 0 then raise exception 'visits: a second run removed something'; end if;
  if (select count(*) from cron.jobs where name = 'visits-forget' and command = 'select private.visits_forget()' and split_part(schedule, ' ', 3) = '*') <> 1 then raise exception 'visits: not run daily'; end if;
end $$;
do $$
begin
  if has_function_privilege('anon', 'private.visits_forget()', 'execute') or has_function_privilege('authenticated', 'private.visits_forget()', 'execute') then
    raise exception 'visits: someone outside can remove visits';
  end if;
end $$;
\echo 'visitor log: kept 180 days, removed once a day: ok'
