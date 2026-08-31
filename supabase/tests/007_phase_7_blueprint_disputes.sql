begin;

select plan(22);

-- 1. Check Function Privileges
select ok(has_function_privilege('authenticated', 'api.admin_configure_blueprint_slots(uuid,jsonb)', 'EXECUTE'), 'authenticated can reach admin_configure_blueprint_slots');
select ok(has_function_privilege('authenticated', 'api.admin_get_tournament_blueprint(uuid)', 'EXECUTE'), 'authenticated can reach admin_get_tournament_blueprint');
select ok(has_function_privilege('authenticated', 'api.admin_list_tournament_attempts(uuid)', 'EXECUTE'), 'authenticated can reach admin_list_tournament_attempts');
select ok(has_function_privilege('authenticated', 'api.admin_force_close_tournament(uuid,text)', 'EXECUTE'), 'authenticated can reach admin_force_close_tournament');
select ok(has_function_privilege('authenticated', 'api.admin_disqualify_attempt(uuid,text)', 'EXECUTE'), 'authenticated can reach admin_disqualify_attempt');

-- 2. Setup Test Data: Create Draft Tournament
do $$
declare
  t_id uuid := '60000000-0000-4000-8000-000000000001';
  s_id uuid;
  u1 uuid := '00000000-0000-4000-8000-000000000001';
begin
  select id into s_id from private.seasons where season_number = 1 limit 1;

  insert into private.tournaments (
    id, season_id, name, slug, opens_at, latest_start_at, closes_at, results_release_at,
    attempt_duration_seconds, question_count, results_mode, created_by
  ) values (
    t_id, s_id, 'Blueprint Test Cup', 'blueprint-test-cup',
    clock_timestamp() + interval '1 hour',
    clock_timestamp() + interval '2 hours',
    clock_timestamp() + interval '3 hours',
    clock_timestamp() + interval '4 hours',
    600, 2, 'AUTO', u1
  );

  insert into private.scoring_rules (
    tournament_id, version, base_correct_points, max_speed_bonus, speed_exponent, submission_grace_ms, created_by
  ) values (
    t_id, 1, 800, 200, 1.50, 500, u1
  );
end;
$$;

-- 3. Test Invalid Blueprint Slot Count
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';

select throws_ok(
  $$select api.admin_configure_blueprint_slots(
    '60000000-0000-4000-8000-000000000001',
    '[{"slot_number": 1, "equivalence_group_id": "20000000-0000-4000-8000-000000000001", "time_limit_seconds": 15}]'::jsonb
  )$$,
  '23514',
  'provided slot count (1) must equal tournament question count (2)',
  'Reject blueprint configuration when slot count does not match tournament question_count'
);
reset role;

-- 4. Test Valid Blueprint Slot Configuration
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';

select lives_ok(
  $$select api.admin_configure_blueprint_slots(
    '60000000-0000-4000-8000-000000000001',
    '[
      {"slot_number": 1, "equivalence_group_id": "20000000-0000-4000-8000-000000000001", "time_limit_seconds": 15},
      {"slot_number": 2, "equivalence_group_id": "20000000-0000-4000-8000-000000000002", "time_limit_seconds": 20}
    ]'::jsonb
  )$$,
  'Admin successfully configures 2 blueprint slots'
);
reset role;

select is(
  (select count(*)::int from private.blueprint_slots where tournament_id = '60000000-0000-4000-8000-000000000001'),
  2,
  '2 blueprint slots persisted in database'
);

-- 5. Test Get Blueprint RPC
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';

select is(
  jsonb_array_length(api.admin_get_tournament_blueprint('60000000-0000-4000-8000-000000000001') -> 'slots'),
  2,
  'get_tournament_blueprint returns 2 configured slots'
);

select ok(
  api.admin_get_tournament_blueprint('60000000-0000-4000-8000-000000000001') ? 'taxonomy',
  'get_tournament_blueprint contains taxonomy choices'
);

select ok(
  api.admin_get_tournament_blueprint('60000000-0000-4000-8000-000000000001') ? 'validation',
  'get_tournament_blueprint contains validation summary'
);
reset role;

-- 6. Test Publishing Tournament
-- Add second question to equivalence group 2 to meet depth requirement if needed
do $$
begin
  insert into private.questions (id, category_id, equivalence_group_id, current_version_id, created_by)
  values ('60000000-0000-4000-8000-000000000099', '10000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002', null, '00000000-0000-4000-8000-000000000001')
  on conflict (id) do nothing;

  insert into private.question_versions (
    id, question_id, version_number, category_id, equivalence_group_id, difficulty,
    question_text, option_1, option_2, option_3, option_4, correct_option, expected_seconds, is_active, created_by
  ) values (
    '60000000-0000-4000-8000-000000000088', '60000000-0000-4000-8000-000000000099', 1, '10000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002', 'MEDIUM',
    'Extra Pool Question', 'Opt 1', 'Opt 2', 'Opt 3', 'Opt 4', 1, 15, true, '00000000-0000-4000-8000-000000000001'
  ) on conflict (id) do nothing;

  update private.questions set current_version_id = '60000000-0000-4000-8000-000000000088' where id = '60000000-0000-4000-8000-000000000099';
end;
$$;

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';

select lives_ok(
  $$select api.admin_publish_tournament('60000000-0000-4000-8000-000000000001')$$,
  'admin successfully publishes tournament with valid blueprint depth'
);
reset role;

select ok(
  (select published_at from private.tournaments where id = '60000000-0000-4000-8000-000000000001') is not null,
  'Tournament published_at is set'
);

-- 7. Test Cannot Modify Blueprint of Published Tournament
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';

select throws_ok(
  $$select api.admin_configure_blueprint_slots(
    '60000000-0000-4000-8000-000000000001',
    '[
      {"slot_number": 1, "equivalence_group_id": "20000000-0000-4000-8000-000000000001", "time_limit_seconds": 15},
      {"slot_number": 2, "equivalence_group_id": "20000000-0000-4000-8000-000000000002", "time_limit_seconds": 20}
    ]'::jsonb
  )$$,
  '55000',
  'cannot modify blueprint slots of an already published tournament',
  'Reject modifying blueprint slots once tournament is published'
);
reset role;

-- 8. Test Attempts List and Infraction Audits
do $$
declare
  t_id uuid := '60000000-0000-4000-8000-000000000001';
  u2 uuid := '00000000-0000-4000-8000-000000000002';
  att_id uuid := '60000000-0000-4000-8000-000000000012';
begin
  insert into private.attempts (
    id, tournament_id, player_user_id, status, started_at, expires_at, current_slot_number, raw_score
  ) values (
    att_id, t_id, u2, 'IN_PROGRESS', clock_timestamp(), clock_timestamp() + interval '10 minutes', 1, 500
  );

  insert into private.anticheat_events (
    attempt_id, player_user_id, event_type, slot_number, metadata
  ) values (
    att_id, u2, 'FULLSCREEN_EXIT', 1, '{"exit_reason": "escape_key"}'::jsonb
  );
end;
$$;

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';

select isnt_empty(
  $$select * from api.admin_list_tournament_attempts('60000000-0000-4000-8000-000000000001')$$,
  'admin_list_tournament_attempts returns player attempts'
);

select is(
  (select fairplay_infractions_count from api.admin_list_tournament_attempts('60000000-0000-4000-8000-000000000001') where player_user_id = '00000000-0000-4000-8000-000000000002'),
  1::bigint,
  'fairplay_infractions_count reflects reported infractions'
);

-- 9. Test Disqualify Attempt RPC
select lives_ok(
  $$select api.admin_disqualify_attempt('60000000-0000-4000-8000-000000000012', 'Multiple unauthorized fullscreen exits')$$,
  'admin can disqualify a player attempt'
);
reset role;

select is(
  (select status::text from private.attempts where id = '60000000-0000-4000-8000-000000000012'),
  'DISQUALIFIED',
  'attempt status changed to DISQUALIFIED'
);

select ok(
  exists (select 1 from private.admin_audit_log where action_type = 'ATTEMPT_DISQUALIFIED'),
  'disqualification recorded in admin audit log'
);

-- 10. Test Force Close Tournament RPC
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';

select lives_ok(
  $$select api.admin_force_close_tournament('60000000-0000-4000-8000-000000000001', 'Emergency early closing by admin')$$,
  'admin can force close active tournament'
);
reset role;

select ok(
  (select force_closed_at from private.tournaments where id = '60000000-0000-4000-8000-000000000001') is not null,
  'Tournament force_closed_at is set'
);

select finish();
rollback;
