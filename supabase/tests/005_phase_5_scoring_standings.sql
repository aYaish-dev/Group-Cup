begin;

select plan(32);

-- Check schema columns
select has_column('private', 'attempt_questions', 'points_awarded', 'attempt_questions has points_awarded');
select has_column('private', 'attempt_questions', 'speed_bonus', 'attempt_questions has speed_bonus');

-- Check function privileges
select ok(has_function_privilege('authenticated', 'api.get_tournament_standings(uuid)', 'EXECUTE'), 'authenticated can execute get_tournament_standings');
select ok(has_function_privilege('authenticated', 'api.get_attempt_review(uuid)', 'EXECUTE'), 'authenticated can execute get_attempt_review');
select ok(has_function_privilege('authenticated', 'api.admin_adjust_attempt_score(uuid,integer,text)', 'EXECUTE'), 'authenticated can reach admin_adjust_attempt_score for internal auth');
select ok(has_function_privilege('authenticated', 'api.admin_release_tournament_results(uuid)', 'EXECUTE'), 'authenticated can reach admin_release_tournament_results for internal auth');
select ok(has_function_privilege('authenticated', 'api.admin_withhold_tournament_results(uuid,text)', 'EXECUTE'), 'authenticated can reach admin_withhold_tournament_results for internal auth');

-- Setup test data: Questions and Tournament as privileged role
do $$
begin
  insert into private.questions (id, category_id, equivalence_group_id, current_version_id, created_by)
  values
    ('50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', null, '00000000-0000-4000-8000-000000000001'),
    ('50000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002', null, '00000000-0000-4000-8000-000000000001')
  on conflict (id) do nothing;

  insert into private.question_versions (
    id, question_id, version_number, category_id, equivalence_group_id, difficulty,
    question_text, option_1, option_2, option_3, option_4, correct_option, expected_seconds, is_active, created_by
  ) values
    ('50000000-0000-4000-8000-000000000011', '50000000-0000-4000-8000-000000000001', 1, '10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 'EASY', 'Sample Q1 History', 'Correct 1', 'Wrong 2', 'Wrong 3', 'Wrong 4', 1, 12, true, '00000000-0000-4000-8000-000000000001'),
    ('50000000-0000-4000-8000-000000000012', '50000000-0000-4000-8000-000000000002', 1, '10000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002', 'MEDIUM', 'Sample Q2 Science', 'Correct 1', 'Wrong 2', 'Wrong 3', 'Wrong 4', 1, 15, true, '00000000-0000-4000-8000-000000000001')
  on conflict (id) do nothing;

  update private.questions set current_version_id = '50000000-0000-4000-8000-000000000011' where id = '50000000-0000-4000-8000-000000000001';
  update private.questions set current_version_id = '50000000-0000-4000-8000-000000000012' where id = '50000000-0000-4000-8000-000000000002';
end;
$$;

insert into private.tournaments (
  id, season_id, name, slug, opens_at, latest_start_at, closes_at, results_release_at,
  attempt_duration_seconds, question_count, results_mode, published_at, created_by
)
select
  '30000000-0000-4000-8000-000000000001'::uuid,
  id, 'Phase 5 Scoring Cup', 'phase-5-scoring-cup',
  clock_timestamp() - interval '10 minutes',
  clock_timestamp() + interval '10 minutes',
  clock_timestamp() + interval '1 hour',
  clock_timestamp() + interval '2 hours',
  600, 2, 'AUTO', clock_timestamp(),
  '00000000-0000-4000-8000-000000000001'
from private.seasons where season_number = 1;

insert into private.scoring_rules (
  tournament_id, version, base_correct_points, max_speed_bonus, speed_exponent, submission_grace_ms, created_by
) values (
  '30000000-0000-4000-8000-000000000001', 1, 800, 200, 1.50, 500, '00000000-0000-4000-8000-000000000001'
);

insert into private.blueprint_slots (tournament_id, slot_number, equivalence_group_id, time_limit_seconds, created_by)
values
  ('30000000-0000-4000-8000-000000000001', 1, '20000000-0000-4000-8000-000000000001', 10, '00000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000001', 2, '20000000-0000-4000-8000-000000000002', 10, '00000000-0000-4000-8000-000000000001');

-- Test 1: compute_question_score calculation unit checks
select is(
  (select o_points_awarded from private.compute_question_score('30000000-0000-4000-8000-000000000001', 10, 'ANSWERED'::private.answer_state, true, 400)),
  1000,
  'fast response under grace period awards max 1000 points (800 base + 200 speed bonus)'
);

select is(
  (select o_points_awarded from private.compute_question_score('30000000-0000-4000-8000-000000000001', 10, 'ANSWERED'::private.answer_state, false, 400)),
  0,
  'incorrect answer awards 0 points'
);

select is(
  (select o_points_awarded from private.compute_question_score('30000000-0000-4000-8000-000000000001', 10, 'NO_ANSWER'::private.answer_state, false, 10000)),
  0,
  'unanswered question awards 0 points'
);

-- Test 2: Start player attempt and play via api RPCs
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';

select lives_ok(
  $$select * from api.start_tournament_attempt('30000000-0000-4000-8000-000000000001')$$,
  'player starts attempt in Phase 5 tournament'
);
reset role;

-- Execute gameplay steps with privileged helper to resolve IDs safely
do $$
declare
  att_id uuid;
  choice_pos smallint;
begin
  select id into att_id from private.attempts where tournament_id = '30000000-0000-4000-8000-000000000001' and player_user_id = '00000000-0000-4000-8000-000000000002';

  -- Fetch Q1
  set local role authenticated;
  set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
  perform * from api.get_current_question(att_id);
  reset role;

  -- Get correct choice position for slot 1
  select array_position(aq.answer_order, v.correct_option)::smallint
  into choice_pos
  from private.attempt_questions aq
  join private.question_versions v on v.id = aq.question_version_id
  where aq.attempt_id = att_id and aq.slot_number = 1;

  -- Submit Q1
  set local role authenticated;
  set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
  perform * from api.submit_current_answer(att_id, 1, choice_pos);
  reset role;

  -- Fetch Q2
  set local role authenticated;
  set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
  perform * from api.get_current_question(att_id);
  reset role;

  -- Get correct choice position for slot 2
  select array_position(aq.answer_order, v.correct_option)::smallint
  into choice_pos
  from private.attempt_questions aq
  join private.question_versions v on v.id = aq.question_version_id
  where aq.attempt_id = att_id and aq.slot_number = 2;

  -- Submit Q2
  set local role authenticated;
  set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
  perform * from api.submit_current_answer(att_id, 2, choice_pos);
  reset role;
end;
$$;

-- Test 3: Verify points computed and stored on attempt
select ok(
  (select raw_score from private.attempts where tournament_id = '30000000-0000-4000-8000-000000000001' and player_user_id = '00000000-0000-4000-8000-000000000002') >= 1600,
  'attempt raw_score contains computed base points + speed bonus for both questions'
);

select is(
  (select count(*)::integer from private.attempt_questions where points_awarded > 0 and attempt_id in (select id from private.attempts where tournament_id = '30000000-0000-4000-8000-000000000001')),
  2,
  'both slot questions recorded positive points_awarded'
);

-- Test 4: Standings access control before results release
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';

select is(
  (select results_released from api.get_tournament_standings('30000000-0000-4000-8000-000000000001') limit 1),
  false,
  'standings indicate results_released is false before release time'
);

select is(
  (select rank from api.get_tournament_standings('30000000-0000-4000-8000-000000000001') limit 1),
  null,
  'ranks and scores are masked before results release'
);

do $$
declare
  att_id uuid;
begin
  select id into att_id from private.attempts where tournament_id = '30000000-0000-4000-8000-000000000001' and player_user_id = '00000000-0000-4000-8000-000000000002';
  set local role authenticated;
  set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
  begin
    perform * from api.get_attempt_review(att_id);
    raise exception 'expected 42501 exception was not thrown';
  exception
    when sqlstate '42501' then
      -- expected
  end;
  reset role;
end;
$$;

-- Test 5: Admin can review attempt anytime & perform adjustments
do $$
declare
  att_id uuid;
begin
  select id into att_id from private.attempts where tournament_id = '30000000-0000-4000-8000-000000000001' and player_user_id = '00000000-0000-4000-8000-000000000002';
  set local role authenticated;
  set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
  perform * from api.get_attempt_review(att_id);
  perform api.admin_adjust_attempt_score(att_id, 50, 'Bonus points for exceptional speed');
  reset role;
end;
$$;

select is(
  (select manual_adjustment from private.attempts where tournament_id = '30000000-0000-4000-8000-000000000001' and player_user_id = '00000000-0000-4000-8000-000000000002'),
  50,
  'manual adjustment is persisted'
);

select ok(
  exists (select 1 from private.admin_audit_log where action_type = 'ATTEMPT_SCORE_ADJUSTED'),
  'score adjustment is recorded in admin audit log'
);

-- Test 6: Safety check - manual release rejected while tournament is open
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select throws_ok(
  $$select api.admin_release_tournament_results('30000000-0000-4000-8000-000000000001')$$,
  '55000',
  'cannot release results before tournament closes',
  'manual results release is rejected while tournament is open'
);
reset role;

-- Close tournament and release
update private.tournaments
set closes_at = clock_timestamp() - interval '1 minute',
    results_mode = 'MANUAL'
where id = '30000000-0000-4000-8000-000000000001';

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select lives_ok(
  $$select api.admin_release_tournament_results('30000000-0000-4000-8000-000000000001')$$,
  'admin can release results once tournament is closed'
);
reset role;

select ok(
  exists (select 1 from private.admin_audit_log where action_type = 'TOURNAMENT_RESULTS_RELEASED'),
  'results release is recorded in admin audit log'
);

-- Test 7: Post-release player access
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';

select is(
  (select results_released from api.get_tournament_standings('30000000-0000-4000-8000-000000000001') limit 1),
  true,
  'standings indicate results_released is true post release'
);

select is(
  (select rank from api.get_tournament_standings('30000000-0000-4000-8000-000000000001') limit 1),
  1,
  'rank 1 is returned in standings'
);

do $$
declare
  att_id uuid;
begin
  select id into att_id from private.attempts where tournament_id = '30000000-0000-4000-8000-000000000001' and player_user_id = '00000000-0000-4000-8000-000000000002';
  set local role authenticated;
  set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
  perform * from api.get_attempt_review(att_id);
  reset role;
end;
$$;

-- Test 8: Results withholding
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';

select lives_ok(
  $$select api.admin_withhold_tournament_results('30000000-0000-4000-8000-000000000001', 'Investigating dispute')$$,
  'admin can withhold results during dispute'
);
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';

select is(
  (select results_released from api.get_tournament_standings('30000000-0000-4000-8000-000000000001') limit 1),
  false,
  'withheld tournament hides standings again'
);
reset role;

select * from finish();
rollback;
