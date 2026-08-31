-- Phase 5: Scoring Engine, Standings, Result-Release Rules & Tournament Completion

alter table private.attempt_questions
  add column if not exists points_awarded integer not null default 0,
  add column if not exists speed_bonus integer not null default 0;

create or replace function private.compute_question_score(
  p_tournament_id uuid,
  p_time_limit_seconds integer,
  p_answer_state private.answer_state,
  p_is_correct boolean,
  p_response_ms integer,
  out o_points_awarded integer,
  out o_speed_bonus integer
)
returns record
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  rules_rec private.scoring_rules%rowtype;
  effective_ms integer;
  total_limit_ms numeric;
  time_ratio numeric;
begin
  select * into rules_rec
  from private.scoring_rules r
  where r.tournament_id = p_tournament_id and r.is_current
  limit 1;

  if not found then
    rules_rec.base_correct_points := 800;
    rules_rec.max_speed_bonus := 200;
    rules_rec.speed_exponent := 1.50;
    rules_rec.submission_grace_ms := 500;
    rules_rec.wrong_points := 0;
    rules_rec.unanswered_points := 0;
  end if;

  if p_answer_state = 'NO_ANSWER' or p_is_correct is null then
    o_points_awarded := coalesce(rules_rec.unanswered_points, 0);
    o_speed_bonus := 0;
    return;
  end if;

  if not p_is_correct then
    o_points_awarded := coalesce(rules_rec.wrong_points, 0);
    o_speed_bonus := 0;
    return;
  end if;

  effective_ms := greatest(0, coalesce(p_response_ms, 0) - rules_rec.submission_grace_ms);
  total_limit_ms := greatest(1, (p_time_limit_seconds * 1000) - rules_rec.submission_grace_ms);
  time_ratio := greatest(0.0, least(1.0, 1.0 - (effective_ms::numeric / total_limit_ms)));

  o_speed_bonus := round(rules_rec.max_speed_bonus::numeric * (time_ratio ^ rules_rec.speed_exponent))::integer;
  o_points_awarded := rules_rec.base_correct_points + o_speed_bonus;
end;
$$;

create or replace function api.submit_current_answer(
  p_attempt_id uuid,
  p_slot_number integer,
  p_choice_position smallint
)
returns table (
  next_slot_number integer,
  attempt_status text,
  submitted_at timestamptz,
  server_now timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  attempt_record private.attempts%rowtype;
  assigned_record private.attempt_questions%rowtype;
  tournament_record private.tournaments%rowtype;
  correct_option smallint;
  selected_option smallint;
  new_status private.attempt_status;
  now_at timestamptz := clock_timestamp();
  elapsed_ms integer;
  calc_points integer;
  calc_speed integer;
  is_ans_correct boolean;
begin
  if p_choice_position is not null and p_choice_position not between 1 and 4 then
    raise exception 'invalid choice position' using errcode = '22023';
  end if;

  select a.* into attempt_record
  from private.attempts a
  where a.id = p_attempt_id and a.player_user_id = auth.uid()
  for update;

  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;

  if attempt_record.status <> 'IN_PROGRESS' or attempt_record.current_slot_number <> p_slot_number then
    raise exception 'answer is not for the current question' using errcode = '55000';
  end if;

  select * into tournament_record from private.tournaments t where t.id = attempt_record.tournament_id;
  select aq.* into assigned_record
  from private.attempt_questions aq
  where aq.attempt_id = attempt_record.id and aq.slot_number = p_slot_number
  for update;

  if not found or assigned_record.question_started_at is null then
    raise exception 'question has not started' using errcode = '55000';
  end if;

  if assigned_record.answered_at is not null then
    raise exception 'answer is already locked' using errcode = '55000';
  end if;

  elapsed_ms := greatest(0, floor(extract(epoch from (now_at - assigned_record.question_started_at)) * 1000)::integer);

  if p_choice_position is null or now_at >= attempt_record.expires_at or now_at >= tournament_record.closes_at or
     now_at >= assigned_record.question_started_at + make_interval(secs => assigned_record.time_limit_seconds) then
    select o_points_awarded, o_speed_bonus
    into calc_points, calc_speed
    from private.compute_question_score(
      attempt_record.tournament_id,
      assigned_record.time_limit_seconds,
      'NO_ANSWER'::private.answer_state,
      false,
      elapsed_ms
    );

    update private.attempt_questions
    set answered_at = now_at,
        answer_state = 'NO_ANSWER',
        selected_choice_position = null,
        selected_option_number = null,
        is_correct = false,
        response_ms = elapsed_ms,
        points_awarded = calc_points,
        speed_bonus = calc_speed
    where id = assigned_record.id;
  else
    selected_option := assigned_record.answer_order[p_choice_position];
    select v.correct_option into correct_option from private.question_versions v where v.id = assigned_record.question_version_id;
    is_ans_correct := (selected_option = correct_option);

    select o_points_awarded, o_speed_bonus
    into calc_points, calc_speed
    from private.compute_question_score(
      attempt_record.tournament_id,
      assigned_record.time_limit_seconds,
      'ANSWERED'::private.answer_state,
      is_ans_correct,
      elapsed_ms
    );

    update private.attempt_questions
    set answered_at = now_at,
        answer_state = 'ANSWERED',
        selected_choice_position = p_choice_position,
        selected_option_number = selected_option,
        is_correct = is_ans_correct,
        response_ms = elapsed_ms,
        points_awarded = calc_points,
        speed_bonus = calc_speed
    where id = assigned_record.id;
  end if;

  attempt_record.current_slot_number := attempt_record.current_slot_number + 1;
  if now_at >= attempt_record.expires_at or now_at >= tournament_record.closes_at then
    new_status := 'TIMED_OUT';
  elsif attempt_record.current_slot_number > tournament_record.question_count then
    new_status := 'COMPLETED';
  else
    new_status := 'IN_PROGRESS';
  end if;

  update private.attempts
  set current_slot_number = attempt_record.current_slot_number,
      status = new_status,
      raw_score = (
        select coalesce(sum(aq.points_awarded), 0)::integer
        from private.attempt_questions aq
        where aq.attempt_id = attempt_record.id
      ),
      completed_at = case when new_status = 'COMPLETED' then now_at else null end
  where id = attempt_record.id;

  return query select attempt_record.current_slot_number, new_status::text, now_at, now_at;
end;
$$;

create or replace function api.get_current_question(p_attempt_id uuid)
returns table (
  attempt_id uuid,
  tournament_name text,
  slot_number integer,
  question_count integer,
  category_name text,
  question_text text,
  choice_a text,
  choice_b text,
  choice_c text,
  choice_d text,
  question_started_at timestamptz,
  time_limit_seconds integer,
  attempt_expires_at timestamptz,
  server_now timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  attempt_record private.attempts%rowtype;
  assigned_record private.attempt_questions%rowtype;
  question_record private.question_versions%rowtype;
  tournament_record private.tournaments%rowtype;
  now_at timestamptz := clock_timestamp();
  elapsed_ms integer;
  calc_points integer;
  calc_speed integer;
begin
  select a.* into attempt_record
  from private.attempts a
  where a.id = p_attempt_id and a.player_user_id = auth.uid()
  for update;

  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;

  select * into tournament_record from private.tournaments t where t.id = attempt_record.tournament_id;

  if attempt_record.status <> 'IN_PROGRESS' then
    return;
  end if;

  if now_at >= attempt_record.expires_at or now_at >= tournament_record.closes_at then
    update private.attempts set status = 'TIMED_OUT' where id = attempt_record.id;
    return;
  end if;

  loop
    if attempt_record.current_slot_number > tournament_record.question_count then
      update private.attempts set status = 'COMPLETED', completed_at = now_at where id = attempt_record.id;
      return;
    end if;

    select aq.* into assigned_record
    from private.attempt_questions aq
    where aq.attempt_id = attempt_record.id and aq.slot_number = attempt_record.current_slot_number
    for update;

    if not found then
      raise exception 'assigned question not found' using errcode = 'P0002';
    end if;

    if assigned_record.answered_at is not null then
      attempt_record.current_slot_number := attempt_record.current_slot_number + 1;
      update private.attempts set current_slot_number = attempt_record.current_slot_number where id = attempt_record.id;
      continue;
    end if;

    if assigned_record.question_started_at is not null and
       now_at >= least(
         assigned_record.question_started_at + make_interval(secs => assigned_record.time_limit_seconds),
         attempt_record.expires_at
       ) then
      elapsed_ms := greatest(0, floor(extract(epoch from (now_at - assigned_record.question_started_at)) * 1000)::integer);
      select o_points_awarded, o_speed_bonus
      into calc_points, calc_speed
      from private.compute_question_score(
        attempt_record.tournament_id,
        assigned_record.time_limit_seconds,
        'NO_ANSWER'::private.answer_state,
        false,
        elapsed_ms
      );

      update private.attempt_questions
      set answered_at = now_at,
          answer_state = 'NO_ANSWER',
          selected_choice_position = null,
          selected_option_number = null,
          is_correct = false,
          response_ms = elapsed_ms,
          points_awarded = calc_points,
          speed_bonus = calc_speed
      where id = assigned_record.id;

      attempt_record.current_slot_number := attempt_record.current_slot_number + 1;
      update private.attempts
      set current_slot_number = attempt_record.current_slot_number,
          raw_score = (
            select coalesce(sum(aq.points_awarded), 0)::integer
            from private.attempt_questions aq
            where aq.attempt_id = attempt_record.id
          )
      where id = attempt_record.id;
      continue;
    end if;

    if assigned_record.question_started_at is null then
      update private.attempt_questions
      set question_started_at = now_at
      where id = assigned_record.id
      returning * into assigned_record;
    end if;

    select * into question_record
    from private.question_versions v where v.id = assigned_record.question_version_id;

    return query
    select
      attempt_record.id,
      tournament_record.name,
      assigned_record.slot_number,
      tournament_record.question_count,
      c.name,
      question_record.question_text,
      case assigned_record.answer_order[1] when 1 then question_record.option_1 when 2 then question_record.option_2 when 3 then question_record.option_3 else question_record.option_4 end,
      case assigned_record.answer_order[2] when 1 then question_record.option_1 when 2 then question_record.option_2 when 3 then question_record.option_3 else question_record.option_4 end,
      case assigned_record.answer_order[3] when 1 then question_record.option_1 when 2 then question_record.option_2 when 3 then question_record.option_3 else question_record.option_4 end,
      case assigned_record.answer_order[4] when 1 then question_record.option_1 when 2 then question_record.option_2 when 3 then question_record.option_3 else question_record.option_4 end,
      assigned_record.question_started_at,
      assigned_record.time_limit_seconds,
      attempt_record.expires_at,
      now_at
    from private.categories c
    where c.id = question_record.category_id;
    return;
  end loop;
end;
$$;

create or replace function private.is_results_released(t private.tournaments)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (
    t.published_at is not null and
    t.archived_at is null and
    t.results_withheld_at is null and
    (clock_timestamp() >= t.closes_at or t.force_closed_at is not null) and
    (
      t.manual_results_published_at is not null or
      (t.results_mode = 'AUTO' and clock_timestamp() >= t.results_release_at)
    )
  );
$$;

create or replace function api.get_tournament_standings(p_tournament_id uuid default null)
returns table (
  tournament_id uuid,
  tournament_name text,
  season_name text,
  results_released boolean,
  results_release_at timestamptz,
  results_mode text,
  closes_at timestamptz,
  total_players integer,
  server_now timestamptz,
  rank integer,
  user_id uuid,
  display_name text,
  final_score integer,
  raw_score integer,
  manual_adjustment integer,
  correct_count integer,
  question_count integer,
  total_time_ms integer,
  attempt_status text,
  is_you boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  tournament_rec private.tournaments%rowtype;
  season_rec private.seasons%rowtype;
  is_released boolean;
  now_at timestamptz := clock_timestamp();
  participant_count integer;
  caller_attempt private.attempts%rowtype;
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if exists (
    select 1 from private.profiles p where p.user_id = auth.uid() and p.locked_at is not null
  ) then
    raise exception 'player account is locked' using errcode = '42501';
  end if;

  if p_tournament_id is not null then
    select * into tournament_rec
    from private.tournaments t
    where t.id = p_tournament_id and t.published_at is not null and t.archived_at is null;
  else
    select * into tournament_rec
    from private.tournaments t
    where t.published_at is not null and t.archived_at is null
    order by (case when t.closes_at > now_at then 0 else 1 end), t.opens_at desc
    limit 1;
  end if;

  if not found then
    return;
  end if;

  select * into season_rec from private.seasons s where s.id = tournament_rec.season_id;
  is_released := private.is_results_released(tournament_rec);

  select count(*)::integer into participant_count
  from private.attempts a
  where a.tournament_id = tournament_rec.id;

  if not is_released then
    select a.* into caller_attempt
    from private.attempts a
    where a.tournament_id = tournament_rec.id and a.player_user_id = auth.uid();

    return query
    select
      tournament_rec.id,
      tournament_rec.name,
      season_rec.name,
      false,
      tournament_rec.results_release_at,
      tournament_rec.results_mode::text,
      tournament_rec.closes_at,
      participant_count,
      now_at,
      null::integer,
      null::uuid,
      null::text,
      null::integer,
      null::integer,
      null::integer,
      null::integer,
      tournament_rec.question_count,
      null::integer,
      caller_attempt.status::text,
      false;
    return;
  end if;

  return query
  with ranked_attempts as (
    select
      a.id as attempt_id,
      a.player_user_id,
      p.display_name,
      a.final_score,
      a.raw_score,
      a.manual_adjustment,
      a.status as attempt_status,
      count(aq.id) filter (where aq.is_correct = true)::integer as correct_count,
      coalesce(sum(aq.response_ms), 0)::integer as total_time_ms,
      coalesce(sum(aq.response_ms) filter (where aq.is_correct = true), 0)::integer as correct_time_ms,
      a.started_at,
      dense_rank() over (
        order by
          a.final_score desc,
          count(aq.id) filter (where aq.is_correct = true) desc,
          coalesce(sum(aq.response_ms) filter (where aq.is_correct = true), 0) asc,
          a.started_at asc
      )::integer as standing_rank
    from private.attempts a
    join private.profiles p on p.user_id = a.player_user_id
    left join private.attempt_questions aq on aq.attempt_id = a.id
    where a.tournament_id = tournament_rec.id
    group by a.id, a.player_user_id, p.display_name, a.final_score, a.raw_score, a.manual_adjustment, a.status, a.started_at
  )
  select
    tournament_rec.id,
    tournament_rec.name,
    season_rec.name,
    true,
    tournament_rec.results_release_at,
    tournament_rec.results_mode::text,
    tournament_rec.closes_at,
    participant_count,
    now_at,
    ra.standing_rank,
    ra.player_user_id,
    ra.display_name,
    ra.final_score,
    ra.raw_score,
    ra.manual_adjustment,
    ra.correct_count,
    tournament_rec.question_count,
    ra.total_time_ms,
    ra.attempt_status::text,
    (ra.player_user_id = auth.uid()) as is_you
  from ranked_attempts ra
  order by ra.standing_rank asc, ra.total_time_ms asc;
end;
$$;

create or replace function api.get_attempt_review(p_attempt_id uuid)
returns table (
  attempt_id uuid,
  tournament_id uuid,
  tournament_name text,
  player_name text,
  slot_number integer,
  question_text text,
  category_name text,
  difficulty text,
  choice_a text,
  choice_b text,
  choice_c text,
  choice_d text,
  selected_choice_position smallint,
  correct_choice_position smallint,
  is_correct boolean,
  answer_state text,
  response_ms integer,
  time_limit_seconds integer,
  points_awarded integer,
  speed_bonus integer,
  raw_score integer,
  manual_adjustment integer,
  final_score integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  attempt_rec private.attempts%rowtype;
  tournament_rec private.tournaments%rowtype;
  player_rec private.profiles%rowtype;
  is_released boolean;
  caller_is_admin boolean;
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select * into attempt_rec
  from private.attempts a
  where a.id = p_attempt_id;

  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;

  select * into tournament_rec from private.tournaments t where t.id = attempt_rec.tournament_id;
  select * into player_rec from private.profiles p where p.user_id = attempt_rec.player_user_id;

  caller_is_admin := private.is_admin();
  is_released := private.is_results_released(tournament_rec);

  if not caller_is_admin then
    if attempt_rec.player_user_id <> auth.uid() then
      raise exception 'access denied' using errcode = '42501';
    end if;

    if not is_released then
      raise exception 'results are not released yet' using errcode = '42501';
    end if;
  end if;

  return query
  select
    attempt_rec.id,
    tournament_rec.id,
    tournament_rec.name,
    player_rec.display_name,
    aq.slot_number,
    v.question_text,
    c.name,
    v.difficulty::text,
    case aq.answer_order[1] when 1 then v.option_1 when 2 then v.option_2 when 3 then v.option_3 else v.option_4 end,
    case aq.answer_order[2] when 1 then v.option_1 when 2 then v.option_2 when 3 then v.option_3 else v.option_4 end,
    case aq.answer_order[3] when 1 then v.option_1 when 2 then v.option_2 when 3 then v.option_3 else v.option_4 end,
    case aq.answer_order[4] when 1 then v.option_1 when 2 then v.option_2 when 3 then v.option_3 else v.option_4 end,
    aq.selected_choice_position,
    array_position(aq.answer_order, v.correct_option)::smallint,
    aq.is_correct,
    aq.answer_state::text,
    aq.response_ms,
    aq.time_limit_seconds,
    aq.points_awarded,
    aq.speed_bonus,
    attempt_rec.raw_score,
    attempt_rec.manual_adjustment,
    attempt_rec.final_score
  from private.attempt_questions aq
  join private.question_versions v on v.id = aq.question_version_id
  join private.categories c on c.id = v.category_id
  where aq.attempt_id = attempt_rec.id
  order by aq.slot_number asc;
end;
$$;

create or replace function api.admin_adjust_attempt_score(
  p_attempt_id uuid,
  p_adjustment integer,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  attempt_rec private.attempts%rowtype;
begin
  if not private.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;

  if nullif(btrim(p_reason), '') is null then
    raise exception 'adjustment reason is required' using errcode = '22023';
  end if;

  select * into attempt_rec
  from private.attempts a
  where a.id = p_attempt_id
  for update;

  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;

  update private.attempts
  set manual_adjustment = p_adjustment
  where id = p_attempt_id;

  perform private.record_admin_audit(
    'ATTEMPT_SCORE_ADJUSTED',
    'ATTEMPT',
    p_attempt_id,
    jsonb_build_object('manual_adjustment', attempt_rec.manual_adjustment, 'final_score', attempt_rec.final_score),
    jsonb_build_object('manual_adjustment', p_adjustment, 'final_score', attempt_rec.raw_score + p_adjustment),
    btrim(p_reason)
  );
end;
$$;

create or replace function api.admin_release_tournament_results(p_tournament_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  tournament_rec private.tournaments%rowtype;
begin
  if not private.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;

  select * into tournament_rec
  from private.tournaments t
  where t.id = p_tournament_id and t.archived_at is null
  for update;

  if not found then
    raise exception 'tournament not found' using errcode = 'P0002';
  end if;

  if clock_timestamp() < tournament_rec.closes_at and tournament_rec.force_closed_at is null then
    raise exception 'cannot release results before tournament closes' using errcode = '55000';
  end if;

  update private.tournaments
  set manual_results_published_at = clock_timestamp(),
      results_withheld_at = null
  where id = p_tournament_id;

  perform private.record_admin_audit(
    'TOURNAMENT_RESULTS_RELEASED',
    'TOURNAMENT',
    p_tournament_id,
    jsonb_build_object('manual_results_published_at', tournament_rec.manual_results_published_at),
    jsonb_build_object('manual_results_published_at', clock_timestamp()),
    null
  );
end;
$$;

create or replace function api.admin_withhold_tournament_results(
  p_tournament_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  tournament_rec private.tournaments%rowtype;
begin
  if not private.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;

  if nullif(btrim(p_reason), '') is null then
    raise exception 'withhold reason is required' using errcode = '22023';
  end if;

  select * into tournament_rec
  from private.tournaments t
  where t.id = p_tournament_id and t.archived_at is null
  for update;

  if not found then
    raise exception 'tournament not found' using errcode = 'P0002';
  end if;

  update private.tournaments
  set results_withheld_at = clock_timestamp()
  where id = p_tournament_id;

  perform private.record_admin_audit(
    'TOURNAMENT_RESULTS_WITHHELD',
    'TOURNAMENT',
    p_tournament_id,
    jsonb_build_object('results_withheld_at', tournament_rec.results_withheld_at),
    jsonb_build_object('results_withheld_at', clock_timestamp()),
    btrim(p_reason)
  );
end;
$$;

revoke all on function private.compute_question_score(uuid, integer, private.answer_state, boolean, integer) from public, anon, authenticated;
revoke all on function private.is_results_released(private.tournaments) from public, anon, authenticated;
revoke all on function api.get_tournament_standings(uuid) from public, anon, authenticated;
revoke all on function api.get_attempt_review(uuid) from public, anon, authenticated;
revoke all on function api.admin_adjust_attempt_score(uuid, integer, text) from public, anon, authenticated;
revoke all on function api.admin_release_tournament_results(uuid) from public, anon, authenticated;
revoke all on function api.admin_withhold_tournament_results(uuid, text) from public, anon, authenticated;

grant execute on function api.get_tournament_standings(uuid) to authenticated;
grant execute on function api.get_attempt_review(uuid) to authenticated;
grant execute on function api.admin_adjust_attempt_score(uuid, integer, text) to authenticated;
grant execute on function api.admin_release_tournament_results(uuid) to authenticated;
grant execute on function api.admin_withhold_tournament_results(uuid, text) to authenticated;

alter default privileges in schema private revoke all on tables from public, anon, authenticated;
alter default privileges in schema private revoke all on sequences from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated;
alter default privileges in schema api revoke execute on functions from public, anon, authenticated;
