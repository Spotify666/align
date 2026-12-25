-- 1,000 players with 20 saved shots each, 100 coaches with 10 of those players each, and 100,000
-- visits: what the tables would hold when the app is busy. Made-up people, made-up numbers.
\set players 1000
\set coaches 100
\set shots 20
create function public.person(n bigint) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function public.shot(n bigint) returns uuid language sql immutable as $$ select ('00000000-0000-4000-9000-' || lpad(n::text, 12, '0'))::uuid $$;
grant execute on function public.person(bigint), public.shot(bigint) to authenticated;
set session_replication_role = replica;
insert into auth.users select person(n) from generate_series(1, :players + :coaches) n;
insert into public.profiles (id, display_name, role, is_minor) select person(n), 'Player ' || n, case when n > :players then 'coach' else 'player' end, n % 4 = 0 and n <= :players from generate_series(1, :players + :coaches) n;
insert into public.consents (user_id, kind, granted, policy_version, created_at)
  select person(n), k, true, 'privacy', now() - interval '30 days' from generate_series(1, :players) n, unnest(array['video_processing', 'cloud_storage', 'coach_sharing', 'guardian']) k;
insert into public.coach_links (coach_id, player_id) select person(:players + 1 + (n - 1) / 10), person(n) from generate_series(1, :players) n;
insert into public.coach_invites (code, coach_id) select 'code' || n, person(:players + n) from generate_series(1, :coaches) n;
insert into public.analyses (id, owner_id, recorded_at, tier, mode, status, status_reason, observed_label, observed_prob, capture_confidence, engine_version, metric_version, registry_hash, input_hash, result_hash, title)
  select shot(n), person(1 + (n - 1) / :shots), now() - (n % :shots) * interval '2 days', 'quick', 'video', case when n % 5 = 0 then 'uncertain_shot' else 'valid' end, 'ok', 'front_foot_defence', 0.9, 0.8, '0', '0', '0', md5(n::text), md5(n::text), 'Shot ' || n
  from generate_series(1, :players * :shots) n;
insert into public.analysis_payloads (analysis_id, owner_id, payload)
  select id, owner_id, (select jsonb_object_agg('m' || i, jsonb_build_object('value', random(), 'said', md5(random()::text), 'meaning', repeat(md5(i::text), 8))) from generate_series(1, 60) i) from public.analyses;
insert into public.observations (analysis_id, owner_id, storage_path, bytes, sha256, frame_count, fps) select id, owner_id, owner_id || '/' || id || '/tracks.bin', 60000, 'x', 120, 30 from public.analyses;
insert into public.media_objects (owner_id, analysis_id, bucket, path, bytes) select owner_id, id, 'evidence', owner_id || '/' || id || '/frame_' || f || '.webp', 40000 from public.analyses, generate_series(1, 6) f;
insert into public.metric_values (analysis_id, owner_id, metric_id, status, value, recorded_at) select id, owner_id, 'metric_' || m, 'measured', random(), recorded_at from public.analyses, generate_series(1, 30) m;
insert into public.reports (analysis_id, owner_id, generator, audience, body) select id, owner_id, 'template', 'player', '{}' from public.analyses;
insert into public.squads (id, coach_id, name) select shot(900000 + n), person(:players + 1 + (n - 1) / 2), 'Squad ' || n from generate_series(1, :coaches * 2) n;
insert into public.squad_members (squad_id, player_id) select shot(900000 + 1 + (n - 1) / 5), person(n) from generate_series(1, :players) n;
insert into public.coach_assessments (analysis_id, coach_id, agrees, focus, notes, reviewed_at)
  select a.id, l.coach_id, 'agree', 'alignment', 'Good', now() from public.analyses a join public.coach_links l on l.player_id = a.owner_id where a.status = 'valid';
insert into public.assignments (coach_id, player_id, analysis_id, focus, drill) select l.coach_id, a.owner_id, a.id, 'alignment', 'Shadow the shot' from public.analyses a join public.coach_links l on l.player_id = a.owner_id where a.status <> 'valid';
insert into public.audit_log (actor_id, subject_owner, action, subject_type, subject_id, created_at)
  select l.coach_id, a.owner_id, 'coach_assessments_insert', 'coach_assessments', a.id::text, a.recorded_at from public.analyses a join public.coach_links l on l.player_id = a.owner_id;
insert into public.audit_log (actor_id, subject_owner, action, subject_type, subject_id, created_at)
  select person(n), person(n), 'consent_granted', 'consent', 'cloud_storage', now() - (n % 90) * interval '1 day' from generate_series(1, :players) n, generate_series(1, 20);
insert into public.shot_profiles (owner_id, analysis_id, display_name, media, signature, shared, engine_version)
  select person(n), n::text, 'Player ' || n, 'video', (select jsonb_object_agg('v' || i, random()) from generate_series(1, 40) i), n % 3 = 0, '0' from generate_series(1, :players) n;
insert into public.visits (session_id, visitor_id, started_at, last_seen_at, active_ms, ip, country, device, os, browser, paths, events)
  select 'session-' || n, 'visitor-' || (n % 40000), t, t + interval '3 minutes', (random() * 300000)::int, '10.0.' || (n % 250) || '.' || (n % 199), 'IN', 'Phone', 'Android', 'Chrome', array['/home', '/check'], '[{"t":0,"k":"page","d":"/home"},{"t":900,"k":"tap","d":"Check your shot"}]'
  from (select n, now() - interval '1 day' - random() * interval '40 days' as t from generate_series(1, 100000) n) s;
-- 1,000 pages open right now.
insert into public.visits (session_id, visitor_id, ip, paths, events) select 'open-page-' || n, 'visitor-open-' || n, '10.0.0.1', array['/home'], '[{"t":0,"k":"page","d":"/home"}]' from generate_series(1, 1000) n;
set session_replication_role = default;
analyze;
