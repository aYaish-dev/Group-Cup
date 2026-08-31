begin;

select plan(25);

-- 1. Check Function Privileges
select ok(has_function_privilege('authenticated', 'api.record_gameplay_telemetry(uuid,text,integer,jsonb)', 'EXECUTE'), 'authenticated can execute record_gameplay_telemetry');
select ok(has_function_privilege('authenticated', 'api.admin_list_fairplay_reports(uuid)', 'EXECUTE'), 'authenticated can reach admin_list_fairplay_reports');
select ok(has_function_privilege('authenticated', 'api.get_season_standings(uuid)', 'EXECUTE'), 'authenticated can execute get_season_standings');
select ok(has_function_privilege('authenticated', 'api.get_player_profile(uuid)', 'EXECUTE'), 'authenticated can execute get_player_profile');
select ok(has_function_privilege('authenticated', 'api.get_dashboard_summary()', 'EXECUTE'), 'authenticated can execute get_dashboard_summary');

-- 2. Setup Test Data (2 Players, 1 Season, 1 Released Tournament) as privileged role
do $$
declare
  t_id uuid := '40000000-0000-4000-8000-000000000001';
  s_id uuid;
  u1 uuid := '00000000-0000-4000-8000-000000000001';
  u2 uuid := '00000000-0000-4000-8000-000000000002';
  a1 uuid := '40000000-0000-4000-8000-000000000011';
  a2 uuid := '40000000-0000-4000-8000-000000000012';
begin
  select id into s_id from private.seasons where season_number = 1 limit 1;

  insert into private.tournaments (
    id, season_id, name, slug, opens_at, latest_start_at, closes_at, results_release_at,
    attempt_duration_seconds, question_count, results_mode, published_at, manual_results_published_at, created_by
  ) values (
    t_id, s_id, 'Championship Test Cup', 'championship-test-cup',
    clock_timestamp() - interval '2 hours',
    clock_timestamp() - interval '90 minutes',
    clock_timestamp() - interval '1 hour',
    clock_timestamp() - interval '30 minutes',
    600, 2, 'AUTO', clock_timestamp() - interval '3 hours', clock_timestamp() - interval '30 minutes',
    u1
  );

  insert into private.attempts (
    id, tournament_id, player_user_id, status, started_at, expires_at, completed_at,
    current_slot_number, raw_score, manual_adjustment
  ) values
    (a1, t_id, u1, 'COMPLETED', clock_timestamp() - interval '80 minutes', clock_timestamp() - interval '70 minutes', clock_timestamp() - interval '75 minutes', 3, 1950, 0),
    (a2, t_id, u2, 'COMPLETED', clock_timestamp() - interval '80 minutes', clock_timestamp() - interval '70 minutes', clock_timestamp() - interval '74 minutes', 3, 1700, 0);

  insert into private.attempt_questions (
    attempt_id, slot_number, question_version_id, answer_order, question_started_at,
    answered_at, answer_state, is_correct, response_ms, points_awarded, speed_bonus
  ) values
    (a1, 1, '10000000-0000-4000-8000-000000000001', array[1,2,3,4]::smallint[], clock_timestamp() - interval '79 minutes', clock_timestamp() - interval '78 minutes', 'ANSWERED', true, 2000, 980, 180),
    (a1, 2, '10000000-0000-4000-8000-000000000002', array[1,2,3,4]::smallint[], clock_timestamp() - interval '77 minutes', clock_timestamp() - interval '76 minutes', 'ANSWERED', true, 2500, 970, 170),
    (a2, 1, '10000000-0000-4000-8000-000000000001', array[1,2,3,4]::smallint[], clock_timestamp() - interval '79 minutes', clock_timestamp() - interval '78 minutes', 'ANSWERED', true, 3000, 900, 100),
    (a2, 2, '10000000-0000-4000-8000-000000000002', array[1,2,3,4]::smallint[], clock_timestamp() - interval '77 minutes', clock_timestamp() - interval '76 minutes', 'ANSWERED', false, 4000, 0, 0);
end;
$$;

-- 3. Test Anti-Cheat Telemetry Recording
do $$
declare
  active_att uuid := '40000000-0000-4000-8000-000000000099';
  t_id uuid := '40000000-0000-4000-8000-000000000001';
  u2 uuid := '00000000-0000-4000-8000-000000000002';
begin
  insert into private.attempts (
    id, tournament_id, player_user_id, status, started_at, expires_at, current_slot_number
  ) values (
    active_att, t_id, u2, 'IN_PROGRESS', clock_timestamp(), clock_timestamp() + interval '10 minutes', 1
  ) on conflict (tournament_id, player_user_id) do update set status = 'IN_PROGRESS';

  set local role authenticated;
  set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
  perform api.record_gameplay_telemetry(active_att, 'VISIBILITY_HIDDEN', 1, jsonb_build_object('reason', 'tab_switch'));
  perform api.record_gameplay_telemetry(active_att, 'WINDOW_BLUR', 1, jsonb_build_object('reason', 'blur'));
  reset role;
end;
$$;

select ok(
  (select count(*)::int from private.anticheat_events where event_type = 'VISIBILITY_HIDDEN') >= 1,
  'Anti-cheat visibility telemetry is recorded in private.anticheat_events'
);

select ok(
  (select count(*)::int from private.anticheat_events where event_type = 'WINDOW_BLUR') >= 1,
  'Anti-cheat window blur telemetry is recorded in private.anticheat_events'
);

-- Admin Fair Play report query
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select isnt_empty(
  $$select * from api.admin_list_fairplay_reports()$$,
  'Admin can retrieve Fair Play telemetry reports'
);
reset role;

-- 4. Test Season Standings RPC
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';

select isnt_empty(
  'select * from api.get_season_standings()',
  'get_season_standings returns populated rows for the season'
);

select is(
  (select rank from api.get_season_standings() where user_id = '00000000-0000-4000-8000-000000000001'),
  1::bigint,
  'Winner player 1 is ranked #1 in season standings'
);

select is(
  (select total_points from api.get_season_standings() where user_id = '00000000-0000-4000-8000-000000000001'),
  1950,
  'Player 1 has correct aggregated total points (1950)'
);

select is(
  (select tournaments_won from api.get_season_standings() where user_id = '00000000-0000-4000-8000-000000000001'),
  1::bigint,
  'Player 1 has 1 tournament won'
);

select is(
  (select accuracy_percentage from api.get_season_standings() where user_id = '00000000-0000-4000-8000-000000000001'),
  100.0,
  'Player 1 has 100.0% accuracy'
);

select is(
  (select is_you from api.get_season_standings() where user_id = '00000000-0000-4000-8000-000000000001'),
  true,
  'is_you is true for caller profile'
);

select is(
  (select is_you from api.get_season_standings() where user_id = '00000000-0000-4000-8000-000000000002'),
  false,
  'is_you is false for other profiles'
);

-- 5. Test Player Profile RPC
select ok(
  (api.get_player_profile('00000000-0000-4000-8000-000000000001') -> 'career_stats' ->> 'total_points')::int >= 1950,
  'Player 1 profile returns correct career total points'
);

select ok(
  (api.get_player_profile('00000000-0000-4000-8000-000000000001') -> 'career_stats' ->> 'tournaments_won')::int >= 1,
  'Player 1 profile returns correct tournament wins'
);

select is(
  (api.get_player_profile('00000000-0000-4000-8000-000000000001') -> 'career_stats' ->> 'accuracy_percentage')::numeric,
  100.0,
  'Player 1 profile returns accurate percentage'
);

select is(
  (api.get_player_profile('00000000-0000-4000-8000-000000000001') -> 'profile' ->> 'email'),
  'owner@groupcup.internal',
  'Owner/admin or self can see own email address'
);

-- 6. Test Badges in Player Profile
select ok(
  exists (
    select 1
    from jsonb_array_elements(api.get_player_profile('00000000-0000-4000-8000-000000000001') -> 'badges') b
    where b->>'id' = 'CHAMPION' and (b->>'unlocked')::boolean = true
  ),
  'Champion badge is unlocked for tournament winner'
);

select ok(
  exists (
    select 1
    from jsonb_array_elements(api.get_player_profile('00000000-0000-4000-8000-000000000001') -> 'badges') b
    where b->>'id' = 'FIRST_STEP' and (b->>'unlocked')::boolean = true
  ),
  'First Step badge is unlocked for active participant'
);

select ok(
  exists (
    select 1
    from jsonb_array_elements(api.get_player_profile('00000000-0000-4000-8000-000000000001') -> 'badges') b
    where b->>'id' = 'PERFECTIONIST' and (b->>'unlocked')::boolean = true
  ),
  'Perfectionist badge is unlocked for 100% correct tournament'
);

-- 7. Test Tournament History in Player Profile
select ok(
  jsonb_array_length(api.get_player_profile('00000000-0000-4000-8000-000000000001') -> 'tournament_history') >= 1,
  'Tournament history contains records'
);

-- 8. Test Dashboard Summary RPC
select ok(
  api.get_dashboard_summary() ? 'player_profile',
  'get_dashboard_summary contains player_profile'
);

select ok(
  api.get_dashboard_summary() ? 'server_now',
  'get_dashboard_summary contains server_now'
);

select ok(
  api.get_dashboard_summary() ? 'recent_events',
  'get_dashboard_summary contains recent_events'
);

select ok(
  api.get_dashboard_summary() ? 'season_leaderboard_preview',
  'get_dashboard_summary contains season_leaderboard_preview'
);

-- 9. Switch to non-admin caller and verify privacy boundary
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select is(
  (api.get_player_profile('00000000-0000-4000-8000-000000000001') -> 'profile' ->> 'email'),
  null,
  'Non-admin caller cannot see other player email in profile'
);

select finish();
rollback;
