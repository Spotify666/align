-- Who may read a shot, worked out once per request instead of once per row.
--
-- private.can_view(owner) asks the database several small questions, and every policy asked it for
-- every row it looked at. Measured on a local copy with 1,000 players and 20,000 shots
-- (scripts/db/load.mjs), one person asking: a coach's list of 200 shots 46 ms, now 5; and
-- "Download my data" went through every account's rows to find one person's, 11 s for the
-- measures alone (the hosted database gives up after 8), now 1 ms.
--
-- private.viewable() is the same rule as a list: the reader, and the players for whom can_view is
-- true. The policies ask whether a row's owner is on it, which the owner indexes answer. The rule
-- itself stays in can_view, in one place. scripts/db/viewable-check.sql holds the two to each
-- other for every pair of people. Undo: supabase/rollback/20261225000200_sharing_rule_once.down.sql.

create function private.viewable()
returns setof uuid
language sql stable security definer set search_path = '' rows 20
as $$
  select (select auth.uid()) where (select auth.uid()) is not null
  union
  select l.player_id from public.coach_links l
  where l.coach_id = (select auth.uid()) and private.can_view(l.player_id)
$$;
revoke execute on function private.viewable() from public, anon;
grant execute on function private.viewable() to authenticated;

alter policy "profiles: read own or linked" on public.profiles using (id = any (array(select private.viewable())));
alter policy "analyses: read" on public.analyses using (owner_id = any (array(select private.viewable())));
alter policy "payloads: read" on public.analysis_payloads using (owner_id = any (array(select private.viewable())));
alter policy "observations: read" on public.observations using (owner_id = any (array(select private.viewable())));
alter policy "metrics: read" on public.metric_values using (owner_id = any (array(select private.viewable())));
alter policy "reports: read" on public.reports using (owner_id = any (array(select private.viewable())));
alter policy "baselines: read" on public.baselines using (owner_id = any (array(select private.viewable())));
alter policy "media: read" on public.media_objects using (owner_id = any (array(select private.viewable())));
alter policy "annotations: read" on public.annotations
  using (exists (select 1 from public.analyses a where a.id = analysis_id and a.owner_id = any (array(select private.viewable()))));

-- A coach's words are read by the coach who wrote them and the player whose shot they are about.
-- The same rule, with the player's shots looked up once, so both halves can use an index.
alter policy "assessments: coach and player read" on public.coach_assessments
  using ((select auth.uid()) = coach_id or analysis_id = any (array(select a.id from public.analyses a where a.owner_id = (select auth.uid()))));
