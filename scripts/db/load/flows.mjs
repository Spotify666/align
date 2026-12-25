// The app's own database calls, flow by flow (src/lib/cloud.ts, src/lib/coach.ts, the pages that
// call them), as pgbench scripts: each run is a random signed-in person going through the access
// rules. Keep them the same as the code: a query added there is added here.
const as = (who) => `begin;\nset local role authenticated;\nselect set_config('test.uid', person(:${who})::text, true);\n`;
const player = `\\set p random(1, 1000)\n\\set s (:p - 1) * 20 + random(1, 20)\n${as("p")}`;
const coach = `\\set c random(1, 100)\n\\set k 1000 + :c\n\\set first (:c - 1) * 10 + 1\n${as("k")}`;
const linked = "array(select person(n) from generate_series(:first, :first + 9) n)";
const end = "commit;\n";

export const FLOWS = {
  "a player opens a saved report": `${player}
select id, title, recorded_at, owner_id from analyses where id = shot(:s);
select payload from analysis_payloads where analysis_id = shot(:s);
select storage_path from observations where analysis_id = shot(:s);
select path from media_objects where analysis_id = shot(:s) and bucket = 'evidence';
${end}`,
  "the coach's words and drills in that report": `${player}
select id, analysis_id, coach_id, agrees, focus, notes, reviewed_at, updated_at from coach_assessments where analysis_id = shot(:s) order by updated_at desc;
select id, coach_id, player_id, analysis_id, focus, drill, retest_by, note, status, created_at, updated_at from assignments where analysis_id = shot(:s) order by created_at desc;
select id, author_id, kind, frame, body, created_at from annotations where analysis_id = shot(:s) order by created_at;
select coach_id from coach_links where status = 'active' limit 1;
${end}`,
  "a player saves a shot to the account": `${player}
\\set r random(1000000, 999999999)
insert into analyses (id, owner_id, tier, mode, status, status_reason, capture_confidence, engine_version, metric_version, registry_hash, input_hash, result_hash) values (shot(:r), person(:p), 'quick', 'video', 'valid', 'ok', 0.8, '0', '0', '0', 'x', 'x') on conflict do nothing;
insert into analysis_payloads (analysis_id, owner_id, payload) select shot(:r), person(:p), payload from analysis_payloads where analysis_id = shot(:s) on conflict do nothing;
insert into observations (analysis_id, owner_id, storage_path, bytes, sha256, frame_count, fps) values (shot(:r), person(:p), 'x/' || :r, 60000, 'x', 120, 30) on conflict do nothing;
insert into metric_values (analysis_id, owner_id, metric_id, status, value, recorded_at) select shot(:r), person(:p), 'metric_' || m, 'measured', random(), now() from generate_series(1, 30) m on conflict do nothing;
insert into reports (analysis_id, owner_id, generator, audience, body) values (shot(:r), person(:p), 'template', 'player', '{}');
insert into media_objects (owner_id, analysis_id, bucket, path, bytes) select person(:p), shot(:r), 'evidence', 'x/' || :r || '/' || f, 40000 from generate_series(1, 6) f on conflict do nothing;
${end}`,
  "the profile page": `${player}
select action, created_at from audit_log order by created_at desc limit 20;
select * from profiles where id = person(:p);
${end}`,
  "Download my data": `${player}
select * from analyses where owner_id = person(:p) order by id limit 1000;
select * from analysis_payloads where owner_id = person(:p) order by analysis_id limit 1000;
select * from metric_values where owner_id = person(:p) order by analysis_id, metric_id limit 1000;
select * from reports where owner_id = person(:p) order by id limit 1000;
select * from baselines where owner_id = person(:p) order by id limit 1000;
select * from annotations order by id limit 1000;
select * from coach_assessments order by id limit 1000;
select * from assignments order by id limit 1000;
select * from audit_log order by id limit 1000;
${end}`,
  "Compare: shared shots and the library": `${player}
select id, display_name, handedness, skill_level, axis, media, signature, created_at, analysis_id, shared from shot_profiles order by created_at desc limit 60;
select s.id, s.shot, s.signature, a.display_name from reference_shots s left join reference_athletes a on a.id = s.athlete_id order by s.created_at desc limit 60;
${end}`,
  "a coach opens the workspace": `${coach}
select code, expires_at from coach_invites where expires_at > now() order by created_at desc;
select player_id, status from coach_links where coach_id = person(:k);
select id, display_name from profiles where id = any (${linked});
select id, name from squads order by created_at;
select squad_id, player_id from squad_members where squad_id in (select id from squads);
select id, owner_id, title, recorded_at, status, observed_label, capture_confidence, requested_shot from analyses where owner_id = any (${linked}) order by recorded_at desc limit 100;
select id, analysis_id, coach_id, agrees, focus, notes, reviewed_at, updated_at from coach_assessments where analysis_id = any (array(select shot(n) from generate_series((:first - 1) * 20 + 1, (:first - 1) * 20 + 100) n)) order by updated_at desc;
select id, coach_id, player_id, analysis_id, focus, drill, retest_by, note, status, created_at, updated_at from assignments order by created_at desc;
${end}`,
  "a coach's history": `${coach}
select id, action, subject_type, subject_id, subject_owner, detail, created_at from audit_log where subject_type in ('squads', 'squad_members', 'coach_assessments', 'assignments', 'coach_link') order by created_at desc limit 50;
${end}`,
  "a coach writes a view and sets a drill": `${coach}
\\set s (:first - 1) * 20 + random(1, 200)
insert into coach_assessments (analysis_id, coach_id, agrees, focus, notes, reviewed_at) values (shot(:s), person(:k), 'agree', 'alignment', 'Good', now()) on conflict (analysis_id, coach_id) do update set notes = excluded.notes, reviewed_at = excluded.reviewed_at;
insert into assignments (coach_id, player_id, analysis_id, focus, drill) values (person(:k), person((:s - 1) / 20 + 1), shot(:s), 'alignment', 'Shadow the shot');
${end}`,
  "a visit is logged": `\\set v random(1, 1000000000)
\\set q random(1, 100000)
set role anon;
select record_visit('session-' || :v, 'visitor-' || :q, 5000, '10.' || (:v % 200) || '.' || (:v % 251) || '.' || (:q % 249), 'IN', null, null, 'Phone', 'Android', 'Chrome', '390x844', 'en', null, array['/home'], '[{"t":0,"k":"page","d":"/home"}]');
`,
  "an open page reports again": `\\set q random(1, 1000)
set role anon;
select record_visit('open-page-' || :q, 'visitor-open-' || :q, 65000, '10.0.0.1', 'IN', null, null, 'Phone', 'Android', 'Chrome', '390x844', 'en', null, array['/home', '/check', '/guide'], '[{"t":0,"k":"page","d":"/home"},{"t":900,"k":"tap","d":"Check your shot"},{"t":2000,"k":"page","d":"/guide"}]');
`,
  "the Visitors page": `set role anon;\nselect visits_overview();\n`,
};
