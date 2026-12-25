-- The sharing rule as a list (private.viewable, migration 20261225000200) against the rule itself
-- (private.can_view): for every pair of people, the same answer; and each table shows exactly the
-- rows the rule allows. A small world of its own, with every state a link can be in: active,
-- revoked, consent never given, given, withdrawn, a player under 18 with, without and after a
-- guardian's agreement, a coach who is also someone's player, and someone with no profile at all.
-- Run by scripts/db/check-rls.sh after guardian-rls.sql.
create function pg_temp.who(n int) returns uuid language sql immutable as $$ select ('77000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
insert into auth.users (id) select pg_temp.who(n) from generate_series(1, 12) n;
-- 1 and 2 are coaches; 3..11 players; 12 has no profile. 1 is also a player of coach 2.
insert into public.profiles (id, is_minor) select pg_temp.who(n), n in (7, 8, 9) from generate_series(1, 11) n;
insert into public.coach_links (coach_id, player_id, status) values
  (pg_temp.who(1), pg_temp.who(3), 'active'), (pg_temp.who(1), pg_temp.who(4), 'revoked'), (pg_temp.who(1), pg_temp.who(5), 'active'),
  (pg_temp.who(1), pg_temp.who(6), 'active'), (pg_temp.who(1), pg_temp.who(7), 'active'), (pg_temp.who(1), pg_temp.who(8), 'active'),
  (pg_temp.who(1), pg_temp.who(9), 'active'), (pg_temp.who(2), pg_temp.who(1), 'active'), (pg_temp.who(2), pg_temp.who(3), 'active'),
  (pg_temp.who(1), pg_temp.who(12), 'active');
insert into public.consents (user_id, kind, granted, policy_version, created_at) values
  (pg_temp.who(1), 'coach_sharing', true, 't', now()), (pg_temp.who(3), 'coach_sharing', true, 't', now()), (pg_temp.who(4), 'coach_sharing', true, 't', now()),
  (pg_temp.who(6), 'coach_sharing', true, 't', now() - interval '2 days'), (pg_temp.who(6), 'coach_sharing', false, 't', now()),
  (pg_temp.who(7), 'coach_sharing', true, 't', now()), (pg_temp.who(7), 'guardian', true, 't', now()),
  (pg_temp.who(8), 'coach_sharing', true, 't', now()),
  (pg_temp.who(9), 'coach_sharing', true, 't', now()), (pg_temp.who(9), 'guardian', true, 't', now() - interval '2 days'), (pg_temp.who(9), 'guardian', false, 't', now()),
  (pg_temp.who(12), 'coach_sharing', true, 't', now());
insert into public.analyses (id, owner_id, tier, mode, status, status_reason, capture_confidence, engine_version, metric_version, registry_hash, input_hash, result_hash)
  select pg_temp.who(100 + n), pg_temp.who(n), 'quick', 'video', 'valid', 'accepted', 0.9, 'x', 'x', 'x', 'x', 'x' from generate_series(1, 12) n;
insert into public.analysis_payloads (analysis_id, owner_id, payload) select pg_temp.who(100 + n), pg_temp.who(n), '{}' from generate_series(1, 12) n;
insert into public.observations (analysis_id, owner_id, storage_path, bytes, sha256, frame_count) select pg_temp.who(100 + n), pg_temp.who(n), 'viewable/' || n, 1, 'x', 1 from generate_series(1, 12) n;
insert into public.metric_values (analysis_id, owner_id, metric_id, status, recorded_at) select pg_temp.who(100 + n), pg_temp.who(n), 'm', 'measured', now() from generate_series(1, 12) n;
insert into public.reports (analysis_id, owner_id, generator, audience, body) select pg_temp.who(100 + n), pg_temp.who(n), 'template', 'player', '{}' from generate_series(1, 12) n;
insert into public.baselines (owner_id, version, stats, analysis_ids) select pg_temp.who(n), 1, '{}', '{}' from generate_series(1, 12) n;
insert into public.media_objects (owner_id, analysis_id, bucket, path, bytes) select pg_temp.who(n), pg_temp.who(100 + n), 'evidence', 'viewable/' || n, 1 from generate_series(1, 12) n;
insert into public.annotations (analysis_id, author_id, kind) select pg_temp.who(100 + n), pg_temp.who(n), 'note' from generate_series(1, 12) n;

insert into public.coach_assessments (analysis_id, coach_id, agrees) values
  (pg_temp.who(103), pg_temp.who(1), 'agree'), (pg_temp.who(107), pg_temp.who(1), 'agree'), (pg_temp.who(103), pg_temp.who(2), 'agree'), (pg_temp.who(101), pg_temp.who(2), 'agree');

do $$
declare
  people uuid[] := array(select pg_temp.who(n) from generate_series(1, 12) n);
  reader uuid;
  wrong int;
  allowed int;
  total int := 0;
  t text;
  seen int;
begin
  foreach reader in array people || null::uuid loop
    perform set_config('test.uid', coalesce(reader::text, ''), true);
    set local role authenticated;
    -- Everyone, not only the twelve: the list may not name anyone the rule doesn't.
    select count(*) into wrong from unnest(people) p where coalesce(private.can_view(p), false) <> (p in (select private.viewable()));
    if wrong > 0 then raise exception 'FAIL % reads differently by the list and by the rule (% people)', reader, wrong; end if;
    select count(*) into allowed from unnest(people) p where private.can_view(p);
    total := total + allowed;
    foreach t in array array['analyses', 'analysis_payloads', 'observations', 'metric_values', 'reports', 'baselines', 'media_objects'] loop
      execute format('select count(*) from public.%I where owner_id = any ($1)', t) into seen using people;
      if seen <> allowed then raise exception 'FAIL % sees % rows of %, the rule allows %', reader, seen, t, allowed; end if;
    end loop;
    select count(*) into seen from public.annotations where author_id = any (people);
    if seen <> allowed then raise exception 'FAIL % sees % annotations, the rule allows %', reader, seen, allowed; end if;
    -- A coach's words: the coach who wrote them, and the player they are about. No one else.
    reset role;
    select count(*) into allowed from public.coach_assessments c join public.analyses a on a.id = c.analysis_id where c.analysis_id = any (array(select pg_temp.who(100 + n) from generate_series(1, 12) n)) and reader in (c.coach_id, a.owner_id);
    set local role authenticated;
    select count(*) into seen from public.coach_assessments where analysis_id = any (array(select pg_temp.who(100 + n) from generate_series(1, 12) n));
    if seen <> allowed then raise exception 'FAIL % sees % of the coaches'' views, the rule allows %', reader, seen, allowed; end if;
    select count(*) into allowed from unnest(people) p where private.can_view(p);
    select count(*) into seen from public.profiles where id = any (people);
    if seen <> allowed - (case when private.can_view(pg_temp.who(12)) then 1 else 0 end) then raise exception 'FAIL % sees % profiles, the rule allows %', reader, seen, allowed; end if;
    reset role;
  end loop;
  -- Twelve see their own; coach 1 also 3, 7 and 12; coach 2 also 1 and 3.
  if total <> 17 then raise exception 'FAIL % pairs may read, 17 expected: the check no longer covers what it says', total; end if;
end $$;
select 'the sharing rule, once per request: all checks passed' as result;
