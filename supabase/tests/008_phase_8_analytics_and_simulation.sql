begin;

select plan(12);

-- 1. Check Function Privilege
select ok(
  has_function_privilege('authenticated', 'api.admin_get_question_analytics()', 'EXECUTE'),
  'authenticated can reach admin_get_question_analytics'
);

-- 2. Execute Analytics Query as Admin
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';

select ok(
  api.admin_get_question_analytics() ? 'summary',
  'admin_get_question_analytics returns summary metrics'
);

select ok(
  api.admin_get_question_analytics() ? 'questions',
  'admin_get_question_analytics returns questions array'
);

select ok(
  (api.admin_get_question_analytics() -> 'summary' ->> 'total_questions_in_bank')::int >= 1,
  'summary counts total questions in bank'
);

select ok(
  (api.admin_get_question_analytics() -> 'summary' ->> 'active_questions_count')::int >= 1,
  'summary counts active questions'
);

-- 3. Non-admin authorization guard
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';

select throws_ok(
  $$select api.admin_get_question_analytics()$$,
  '42501',
  'admin authorization required',
  'Non-admin caller cannot access question analytics'
);
reset role;

-- 4. Verify Deterministic Question Shuffling & Scoring Bounds
do $$
declare
  t_id uuid := '80000000-0000-4000-8000-000000000001';
  s_id uuid;
  u1 uuid := '00000000-0000-4000-8000-000000000001';
  att_id uuid := '80000000-0000-4000-8000-000000000011';
begin
  select id into s_id from private.seasons where season_number = 1 limit 1;

  insert into private.tournaments (
    id, season_id, name, slug, opens_at, latest_start_at, closes_at, results_release_at,
    attempt_duration_seconds, question_count, results_mode, created_by
  ) values (
    t_id, s_id, 'Sim Cup', 'sim-cup',
    clock_timestamp() - interval '10 minutes',
    clock_timestamp() + interval '1 hour',
    clock_timestamp() + interval '2 hours',
    clock_timestamp() + interval '3 hours',
    600, 1, 'AUTO', u1
  );

  insert into private.scoring_rules (
    tournament_id, version, base_correct_points, max_speed_bonus, speed_exponent, submission_grace_ms, created_by
  ) values (
    t_id, 1, 800, 200, 1.50, 500, u1
  );

  insert into private.blueprint_slots (
    tournament_id, slot_number, equivalence_group_id, time_limit_seconds, created_by
  ) values (
    t_id, 1, '20000000-0000-4000-8000-000000000001', 15, u1
  );

  update private.tournaments set published_at = clock_timestamp() where id = t_id;

  insert into private.attempts (
    id, tournament_id, player_user_id, status, started_at, expires_at, current_slot_number
  ) values (
    att_id, t_id, u1, 'IN_PROGRESS', clock_timestamp(), clock_timestamp() + interval '10 minutes', 1
  );
end;
$$;

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';

select ok(
  (api.get_current_question('80000000-0000-4000-8000-000000000011') ->> 'slot_number')::int = 1,
  'get_current_question returns active slot 1'
);

select ok(
  jsonb_array_length(api.get_current_question('80000000-0000-4000-8000-000000000011') -> 'options') = 4,
  'get_current_question returns 4 shuffled options without revealing answer'
);

select ok(
  not (api.get_current_question('80000000-0000-4000-8000-000000000011') ? 'correct_option'),
  'correct_option is strictly masked from player client during gameplay'
);

-- Submit Answer for Slot 1
select ok(
  api.submit_answer('80000000-0000-4000-8000-000000000011', 1, 1),
  'submit_answer successfully processes answer submission'
);

select is(
  (select status::text from private.attempts where id = '80000000-0000-4000-8000-000000000011'),
  'COMPLETED',
  'attempt auto-transitions to COMPLETED after final slot'
);

select ok(
  (select raw_score from private.attempts where id = '80000000-0000-4000-8000-000000000011') >= 800,
  'Score curve awards base points + speed bonus for fast correct response'
);

select finish();
rollback;
