begin;

select plan(30);

select has_table('private', 'attempt_questions', 'attempt questions table exists');
select ok(
  (select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'private' and c.relname = 'attempt_questions'),
  'attempt questions have row level security enabled'
);
select ok(not has_table_privilege('authenticated', 'private.attempt_questions', 'SELECT'), 'players cannot read assigned questions directly');
select ok(has_function_privilege('authenticated', 'api.get_current_question(uuid)', 'EXECUTE'), 'players can request the current-question RPC');
select ok(has_function_privilege('authenticated', 'api.submit_current_answer(uuid,integer,smallint)', 'EXECUTE'), 'players can reach the locked-answer RPC');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
do $$
begin
  perform api.admin_create_question('Who was the first person on the Moon?', 'Neil Armstrong', 'Yuri Gagarin', 'Buzz Aldrin', 'John Glenn', 1::smallint, '10000000-0000-4000-8000-000000000002', 'EASY', '20000000-0000-4000-8000-000000000001', 12);
  perform api.admin_create_question('In which year did the Berlin Wall fall?', '1989', '1987', '1991', '1985', 1::smallint, '10000000-0000-4000-8000-000000000002', 'EASY', '20000000-0000-4000-8000-000000000001', 12);
  perform api.admin_create_question('What is the powerhouse of the cell?', 'Mitochondrion', 'Nucleus', 'Ribosome', 'Golgi apparatus', 1::smallint, '10000000-0000-4000-8000-000000000003', 'MEDIUM', '20000000-0000-4000-8000-000000000002', 15);
  perform api.admin_create_question('Which molecule carries genetic information?', 'DNA', 'ATP', 'Glucose', 'Insulin', 1::smallint, '10000000-0000-4000-8000-000000000003', 'MEDIUM', '20000000-0000-4000-8000-000000000002', 15);
end;
$$;
reset role;

insert into private.tournaments (
  season_id, name, slug, opens_at, latest_start_at, closes_at, results_release_at,
  attempt_duration_seconds, question_count, published_at, created_by
)
select id, 'Phase 4 Gameplay Cup', 'phase-4-gameplay-cup', clock_timestamp() - interval '1 minute',
  clock_timestamp() + interval '10 minutes', clock_timestamp() + interval '1 hour',
  clock_timestamp() + interval '61 minutes', 600, 2, clock_timestamp(),
  '00000000-0000-4000-8000-000000000001'
from private.seasons where season_number = 1;

insert into private.blueprint_slots (tournament_id, slot_number, equivalence_group_id, time_limit_seconds, created_by)
select id, 1, '20000000-0000-4000-8000-000000000001'::uuid, 12, '00000000-0000-4000-8000-000000000001'::uuid
from private.tournaments where slug = 'phase-4-gameplay-cup'
union all
select id, 2, '20000000-0000-4000-8000-000000000002'::uuid, 15, '00000000-0000-4000-8000-000000000001'::uuid
from private.tournaments where slug = 'phase-4-gameplay-cup';

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select lives_ok(
  $$select * from api.start_tournament_attempt((select tournament_id from api.get_tournament_lobby(null)))$$,
  'player can create a fully assigned private attempt'
);
reset role;

select is((select count(*)::integer from private.attempt_questions), 2, 'the full blueprint is assigned server-side');
select ok(
  not exists (
    select 1
    from private.attempt_questions aq
    join private.question_versions v on v.id = aq.question_version_id
    join private.blueprint_slots s on s.tournament_id = (select tournament_id from private.attempts where id = aq.attempt_id) and s.slot_number = aq.slot_number
    where v.equivalence_group_id <> s.equivalence_group_id
  ),
  'every assigned question matches its blueprint equivalence group'
);
select ok(
  not exists (select 1 from private.attempt_questions where not (answer_order @> array[1,2,3,4]::smallint[] and array_length(answer_order, 1) = 4)),
  'every answer order is a complete permutation'
);
select is((select count(*)::integer from private.question_versions where is_frozen), 2, 'served question versions are frozen');
select is((select count(distinct question_version_id)::integer from private.attempt_questions), 2, 'an attempt never repeats a question version');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select lives_ok(
  $$select * from api.get_current_question((select attempt_id from api.get_tournament_lobby(null)))$$,
  'player can receive the current question'
);
select is(
  (select slot_number from api.get_current_question((select attempt_id from api.get_tournament_lobby(null)))),
  1,
  'only slot one is current initially'
);
reset role;

select ok(
  not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'api' and p.proname = 'get_current_question'
      and p.proargnames && array['correct_option', 'is_correct', 'selected_option_number']::text[]
  ),
  'current-question API exposes no correctness fields'
);

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select lives_ok(
  $$select * from api.submit_current_answer((select attempt_id from api.get_tournament_lobby(null)), 1, 1::smallint)$$,
  'player can submit the current answer once'
);
reset role;

select is((select count(*)::integer from private.attempt_questions where slot_number = 1 and answered_at is not null), 1, 'the submitted answer is permanently recorded');
select is((select current_slot_number from private.attempts where player_user_id = '00000000-0000-4000-8000-000000000002'), 2, 'submission advances the server-side current slot');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select throws_ok(
  $$select * from api.submit_current_answer((select attempt_id from api.get_tournament_lobby(null)), 1, 2::smallint)$$,
  '55000', 'answer is not for the current question', 'answer replay is rejected'
);
select is(
  (select slot_number from api.get_current_question((select attempt_id from api.get_tournament_lobby(null)))),
  2,
  'the next request returns only slot two'
);
select lives_ok(
  $$select * from api.submit_current_answer((select attempt_id from api.get_tournament_lobby(null)), 2, 1::smallint)$$,
  'player can submit the final answer'
);
reset role;

select is((select status::text from private.attempts where player_user_id = '00000000-0000-4000-8000-000000000002'), 'COMPLETED', 'final submission completes the attempt');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select is((select count(*)::integer from api.get_current_question((select attempt_id from api.get_tournament_lobby(null)))), 0, 'completed attempts expose no current question');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select lives_ok(
  $$select * from api.start_tournament_attempt((select tournament_id from api.get_tournament_lobby(null)))$$,
  'participating owner receives a private assigned attempt'
);
reset role;

select is((select count(*)::integer from private.attempts), 2, 'two players create exactly two attempts');
select is(
  (
    select count(*)::integer
    from private.attempt_questions player_q
    join private.attempts player_a on player_a.id = player_q.attempt_id and player_a.player_user_id = '00000000-0000-4000-8000-000000000002'
    join private.attempt_questions owner_q on owner_q.question_version_id = player_q.question_version_id
    join private.attempts owner_a on owner_a.id = owner_q.attempt_id and owner_a.player_user_id = '00000000-0000-4000-8000-000000000001'
  ),
  0,
  'least-used assignment minimizes overlap when alternatives exist'
);

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select lives_ok(
  $$select * from api.get_current_question((select attempt_id from api.get_tournament_lobby(null)))$$,
  'participating owner can receive their current question'
);
select lives_ok(
  $$select * from api.submit_current_answer((select attempt_id from api.get_tournament_lobby(null)), 1, null)$$,
  'an expired client timer can submit an explicit no-answer'
);
reset role;

select ok(
  exists (
    select 1 from private.attempt_questions aq
    join private.attempts a on a.id = aq.attempt_id
    where a.player_user_id = '00000000-0000-4000-8000-000000000001'
      and aq.slot_number = 1 and aq.answer_state = 'NO_ANSWER'
      and aq.selected_choice_position is null and aq.selected_option_number is null
      and aq.is_correct = false
  ),
  'no-answer is stored without a selected option'
);

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select throws_ok(
  $$select * from api.admin_list_questions()$$,
  '42501', 'admin access required', 'an admin with an active attempt cannot access correct answers'
);
reset role;

select ok(
  not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'api' and p.proname = 'submit_current_answer'
      and p.proargnames && array['is_correct', 'correct_option', 'selected_option_number']::text[]
  ),
  'answer submission response exposes no correctness fields'
);

select * from finish();
rollback;
