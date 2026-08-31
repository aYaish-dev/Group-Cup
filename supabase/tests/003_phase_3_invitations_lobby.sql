begin;

select plan(22);

select has_table('private', 'tournament_entries', 'tournament entries table exists');
select has_table('private', 'attempts', 'attempts table exists');

select ok(
  (select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'private' and c.relname = 'tournament_entries'),
  'tournament entries have row level security enabled'
);
select ok(
  (select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'private' and c.relname = 'attempts'),
  'attempts have row level security enabled'
);
select ok(not has_table_privilege('authenticated', 'private.tournament_entries', 'SELECT'), 'players cannot read lobby rows directly');
select ok(not has_table_privilege('authenticated', 'private.attempts', 'SELECT'), 'players cannot read attempts directly');
select ok(has_function_privilege('authenticated', 'api.admin_create_invitation(text,text,timestamptz)', 'EXECUTE'), 'authenticated role can reach internally authorized invitation creation');
select ok(has_function_privilege('authenticated', 'api.start_tournament_attempt(uuid)', 'EXECUTE'), 'authenticated role can reach server-authorized attempt start');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select lives_ok(
  $$select api.admin_create_invitation(repeat('a', 64), 'New Player', clock_timestamp() + interval '7 days')$$,
  'an owner can create an invitation hash'
);
reset role;

select ok(exists(select 1 from private.admin_audit_log where action_type = 'INVITATION_CREATED'), 'invitation creation is audited');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select is((select count(*)::integer from api.admin_list_invitations()), 1, 'owner can list invitations');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select throws_ok(
  $$select api.admin_create_invitation(repeat('b', 64), 'Forbidden Player', clock_timestamp() + interval '7 days')$$,
  '42501', 'admin access required', 'a player cannot create invitations'
);
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select lives_ok(
  format('select api.admin_revoke_invitation(%L::uuid, %L)', (select invitation_id from api.admin_list_invitations() limit 1), 'No longer needed'),
  'an owner can revoke an unused invitation'
);
reset role;

select ok(exists(select 1 from private.admin_audit_log where action_type = 'INVITATION_REVOKED'), 'invitation revocation is audited');

insert into private.tournaments (
  season_id, name, slug, opens_at, latest_start_at, closes_at, results_release_at,
  attempt_duration_seconds, question_count, published_at, created_by
)
select id, 'Phase 3 Open Cup', 'phase-3-open-cup', clock_timestamp() - interval '1 minute',
  clock_timestamp() + interval '10 minutes', clock_timestamp() + interval '1 hour',
  clock_timestamp() + interval '61 minutes', 300, 1, clock_timestamp(),
  '00000000-0000-4000-8000-000000000001'
from private.seasons where season_number = 1;

insert into private.questions (id, created_by)
values ('30000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001');

insert into private.question_versions (
  id, question_id, version, question_text, option_1, option_2, option_3, option_4,
  correct_option, category_id, difficulty, equivalence_group_id, expected_seconds, created_by
) values (
  '31000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 1,
  'Which year did Apollo 11 land on the Moon?', '1969', '1965', '1971', '1968', 1,
  '10000000-0000-4000-8000-000000000002', 'EASY',
  '20000000-0000-4000-8000-000000000001', 12, '00000000-0000-4000-8000-000000000001'
);

update private.questions
set current_version_id = '31000000-0000-4000-8000-000000000001'
where id = '30000000-0000-4000-8000-000000000001';

insert into private.blueprint_slots (tournament_id, slot_number, equivalence_group_id, time_limit_seconds, created_by)
select id, 1, '20000000-0000-4000-8000-000000000001', 12, '00000000-0000-4000-8000-000000000001'
from private.tournaments where slug = 'phase-3-open-cup';

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select is((select count(*)::integer from api.get_tournament_lobby(null)), 1, 'player receives one available lobby');
select lives_ok(
  $$select api.set_lobby_ready((select tournament_id from api.get_tournament_lobby(null)), true)$$,
  'player can mark themselves ready'
);
reset role;

select is((select count(*)::integer from private.tournament_entries where ready_at is not null), 1, 'ready state is persisted');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select lives_ok(
  $$select * from api.start_tournament_attempt((select tournament_id from api.get_tournament_lobby(null)))$$,
  'player can start during the server-authorized window'
);
reset role;

select is((select count(*)::integer from private.attempts), 1, 'starting creates one attempt');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select lives_ok(
  $$select * from api.start_tournament_attempt((select tournament_id from api.get_tournament_lobby(null)))$$,
  'replaying start resumes the active attempt'
);
reset role;

select is((select count(*)::integer from private.attempts), 1, 'replayed start does not duplicate attempts');
select ok(
  (select a.expires_at <= t.closes_at from private.attempts a join private.tournaments t on t.id = a.tournament_id limit 1),
  'attempt expiry never exceeds tournament close time'
);

select * from finish();
rollback;
