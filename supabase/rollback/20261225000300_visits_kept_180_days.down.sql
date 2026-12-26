-- Undo 20261225000300: visits are kept until someone removes them. The Privacy page then says
-- something that isn't true: change its "180 days" in the same release.
select cron.unschedule('visits-forget');
drop function private.visits_forget();
