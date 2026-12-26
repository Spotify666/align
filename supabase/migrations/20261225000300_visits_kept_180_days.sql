-- The Privacy page says a visit is kept for 180 days, and nothing ever removed one: the first
-- turns 180 days old on 2027-04-05. Now a job removes them once a day, after the media clean-up.
-- The first run removes nothing; a day's worth is at most the 5,000 new visits a day the log takes.

create function private.visits_forget()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  gone bigint;
begin
  delete from public.visits where started_at < now() - interval '180 days';
  get diagnostics gone = row_count;
  return gone;
end
$$;
revoke execute on function private.visits_forget() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('visits-forget', '41 3 * * *', 'select private.visits_forget()');
