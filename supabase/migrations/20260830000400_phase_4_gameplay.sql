create type private.answer_state as enum ('ANSWERED', 'NO_ANSWER');

create table private.attempt_questions (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references private.attempts(id) on delete restrict,
  slot_number integer not null check (slot_number > 0),
  question_version_id uuid not null references private.question_versions(id) on delete restrict,
  answer_order smallint[] not null,
  time_limit_seconds integer not null check (time_limit_seconds between 3 and 300),
  question_started_at timestamptz,
  answered_at timestamptz,
  answer_state private.answer_state,
  selected_choice_position smallint check (selected_choice_position between 1 and 4),
  selected_option_number smallint check (selected_option_number between 1 and 4),
  is_correct boolean,
  response_ms integer check (response_ms >= 0),
  created_at timestamptz not null default clock_timestamp(),
  constraint attempt_questions_slot_unique unique (attempt_id, slot_number),
  constraint attempt_questions_version_unique unique (attempt_id, question_version_id),
  constraint attempt_questions_order_is_permutation check (
    array_length(answer_order, 1) = 4 and
    answer_order @> array[1, 2, 3, 4]::smallint[]
  ),
  constraint attempt_questions_time_order check (
    answered_at is null or (question_started_at is not null and answered_at >= question_started_at)
  ),
  constraint attempt_questions_answer_consistent check (
    (
      answered_at is null and answer_state is null and selected_choice_position is null and
      selected_option_number is null and is_correct is null and response_ms is null
    ) or (
      answered_at is not null and answer_state = 'ANSWERED' and
      selected_choice_position is not null and selected_option_number is not null and
      is_correct is not null and response_ms is not null
    ) or (
      answered_at is not null and answer_state = 'NO_ANSWER' and
      selected_choice_position is null and selected_option_number is null and
      is_correct = false and response_ms is not null
    )
  )
);

create index attempt_questions_current_idx
  on private.attempt_questions (attempt_id, slot_number, answered_at);
create index attempt_questions_usage_idx
  on private.attempt_questions (question_version_id);

alter table private.attempt_questions enable row level security;
revoke all on private.attempt_questions from public, anon, authenticated;

create or replace function private.is_admin(p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from private.profiles p
    where p.user_id = p_user_id
      and p.role in ('OWNER', 'ADMIN')
      and p.locked_at is null
      and not exists (
        select 1 from private.attempts a
        where a.player_user_id = p_user_id
          and a.status = 'IN_PROGRESS'
          and a.expires_at > clock_timestamp()
      )
  );
$$;

create or replace function api.admin_publish_tournament(p_tournament_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  tournament_record private.tournaments%rowtype;
  slot_count integer;
begin
  if not private.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;

  select * into tournament_record
  from private.tournaments
  where id = p_tournament_id and archived_at is null
  for update;

  if not found then
    raise exception 'tournament not found' using errcode = 'P0002';
  end if;

  select count(*) into slot_count
  from private.blueprint_slots
  where tournament_id = p_tournament_id;

  if slot_count <> tournament_record.question_count then
    raise exception 'blueprint slot count must equal tournament question count' using errcode = '23514';
  end if;

  if exists (
    select s.equivalence_group_id
    from private.blueprint_slots s
    where s.tournament_id = p_tournament_id
    group by s.equivalence_group_id
    having (
      select count(*)
      from private.question_versions v
      join private.questions q on q.id = v.question_id and q.current_version_id = v.id
      where v.equivalence_group_id = s.equivalence_group_id
        and v.is_active and q.is_active and q.archived_at is null
    ) < greatest(2, count(*))
  ) then
    raise exception 'question pools do not contain enough active equivalent questions' using errcode = '23514';
  end if;

  update private.tournaments
  set published_at = clock_timestamp()
  where id = p_tournament_id;

  perform private.record_admin_audit(
    'TOURNAMENT_PUBLISHED', 'TOURNAMENT', p_tournament_id,
    jsonb_build_object('published_at', tournament_record.published_at),
    jsonb_build_object('published_at', clock_timestamp()), null
  );
end;
$$;

create or replace function api.start_tournament_attempt(p_tournament_id uuid)
returns table (
  attempt_id uuid,
  status text,
  started_at timestamptz,
  expires_at timestamptz,
  server_now timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  tournament_record private.tournaments%rowtype;
  existing_attempt private.attempts%rowtype;
  new_attempt private.attempts%rowtype;
  slot_record record;
  selected_version_id uuid;
  shuffled_order smallint[];
  now_at timestamptz := clock_timestamp();
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if not exists (
    select 1 from private.profiles p where p.user_id = auth.uid() and p.locked_at is null
  ) then
    raise exception 'player account is locked' using errcode = '42501';
  end if;

  select * into tournament_record
  from private.tournaments t
  where t.id = p_tournament_id and t.published_at is not null
    and t.archived_at is null and t.force_closed_at is null
  for update;

  if not found then
    raise exception 'tournament is unavailable' using errcode = 'P0002';
  end if;

  select * into existing_attempt
  from private.attempts a
  where a.tournament_id = p_tournament_id and a.player_user_id = auth.uid();

  if found then
    if existing_attempt.status = 'IN_PROGRESS' and existing_attempt.expires_at > now_at then
      return query select existing_attempt.id, existing_attempt.status::text,
        existing_attempt.started_at, existing_attempt.expires_at, now_at;
      return;
    end if;
    raise exception 'an attempt already exists' using errcode = '55000';
  end if;

  if now_at < tournament_record.opens_at then
    raise exception 'tournament has not opened' using errcode = '55000';
  end if;

  if now_at > tournament_record.latest_start_at then
    raise exception 'latest start time has passed' using errcode = '55000';
  end if;

  if (select count(*) from private.blueprint_slots s where s.tournament_id = p_tournament_id) <> tournament_record.question_count then
    raise exception 'tournament blueprint is incomplete' using errcode = '23514';
  end if;

  insert into private.tournament_entries (tournament_id, player_user_id, ready_at)
  values (p_tournament_id, auth.uid(), now_at)
  on conflict (tournament_id, player_user_id)
  do update set ready_at = coalesce(private.tournament_entries.ready_at, now_at);

  insert into private.attempts (
    tournament_id, player_user_id, status, started_at, expires_at
  ) values (
    p_tournament_id,
    auth.uid(),
    'IN_PROGRESS',
    now_at,
    least(now_at + make_interval(secs => tournament_record.attempt_duration_seconds), tournament_record.closes_at)
  ) returning * into new_attempt;

  for slot_record in
    select s.slot_number, s.equivalence_group_id, s.time_limit_seconds
    from private.blueprint_slots s
    where s.tournament_id = p_tournament_id
    order by s.slot_number
  loop
    select v.id into selected_version_id
    from private.question_versions v
    join private.questions q on q.id = v.question_id and q.current_version_id = v.id
    where v.equivalence_group_id = slot_record.equivalence_group_id
      and v.is_active and q.is_active and q.archived_at is null
      and not exists (
        select 1 from private.attempt_questions own
        where own.attempt_id = new_attempt.id and own.question_version_id = v.id
      )
    order by (
      select count(*)
      from private.attempt_questions used
      join private.attempts used_attempt on used_attempt.id = used.attempt_id
      where used.question_version_id = v.id
        and used_attempt.tournament_id = p_tournament_id
    ), gen_random_uuid()
    limit 1;

    if selected_version_id is null then
      raise exception 'question pool is exhausted for slot %', slot_record.slot_number using errcode = '23514';
    end if;

    select array_agg(option_number order by gen_random_uuid())::smallint[]
    into shuffled_order
    from generate_series(1, 4) as option_number;

    insert into private.attempt_questions (
      attempt_id, slot_number, question_version_id, answer_order, time_limit_seconds
    ) values (
      new_attempt.id, slot_record.slot_number, selected_version_id, shuffled_order, slot_record.time_limit_seconds
    );
  end loop;

  update private.question_versions v
  set is_frozen = true
  where v.id in (
    select aq.question_version_id from private.attempt_questions aq where aq.attempt_id = new_attempt.id
  ) and not v.is_frozen;

  return query select new_attempt.id, new_attempt.status::text,
    new_attempt.started_at, new_attempt.expires_at, now_at;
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
      update private.attempt_questions
      set answered_at = now_at,
          answer_state = 'NO_ANSWER',
          is_correct = false,
          response_ms = greatest(0, floor(extract(epoch from (now_at - assigned_record.question_started_at)) * 1000)::integer)
      where id = assigned_record.id;
      attempt_record.current_slot_number := attempt_record.current_slot_number + 1;
      update private.attempts set current_slot_number = attempt_record.current_slot_number where id = attempt_record.id;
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
    update private.attempt_questions
    set answered_at = now_at, answer_state = 'NO_ANSWER', is_correct = false, response_ms = elapsed_ms
    where id = assigned_record.id;
  else
    selected_option := assigned_record.answer_order[p_choice_position];
    select v.correct_option into correct_option from private.question_versions v where v.id = assigned_record.question_version_id;

    update private.attempt_questions
    set answered_at = now_at,
        answer_state = 'ANSWERED',
        selected_choice_position = p_choice_position,
        selected_option_number = selected_option,
        is_correct = selected_option = correct_option,
        response_ms = elapsed_ms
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
      completed_at = case when new_status = 'COMPLETED' then now_at else null end
  where id = attempt_record.id;

  return query select attempt_record.current_slot_number, new_status::text, now_at, now_at;
end;
$$;

revoke all on function api.get_current_question(uuid) from public, anon, authenticated;
revoke all on function api.submit_current_answer(uuid, integer, smallint) from public, anon, authenticated;
grant execute on function api.get_current_question(uuid) to authenticated;
grant execute on function api.submit_current_answer(uuid, integer, smallint) to authenticated;

alter default privileges in schema private revoke all on tables from public, anon, authenticated;
alter default privileges in schema private revoke all on sequences from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated;
alter default privileges in schema api revoke execute on functions from public, anon, authenticated;
