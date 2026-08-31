-- Phase 7: Visual Blueprint Slot Builder & Admin Dispute Management Console

-- 1. Configure Blueprint Slots RPC
create or replace function api.admin_configure_blueprint_slots(
  p_tournament_id uuid,
  p_slots jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  tournament_rec private.tournaments%rowtype;
  slot_elem jsonb;
  s_num integer;
  eq_id uuid;
  t_limit integer;
  provided_count integer;
begin
  if not private.is_admin() then
    raise exception 'admin authorization required' using errcode = '42501';
  end if;

  select * into tournament_rec
  from private.tournaments t
  where t.id = p_tournament_id and t.archived_at is null
  for update;

  if not found then
    raise exception 'tournament not found' using errcode = 'P0002';
  end if;

  if tournament_rec.published_at is not null then
    raise exception 'cannot modify blueprint slots of an already published tournament' using errcode = '55000';
  end if;

  if jsonb_typeof(p_slots) <> 'array' then
    raise exception 'slots must be an array' using errcode = '22023';
  end if;

  provided_count := jsonb_array_length(p_slots);
  if provided_count <> tournament_rec.question_count then
    raise exception 'provided slot count (%) must equal tournament question count (%)',
      provided_count, tournament_rec.question_count
      using errcode = '23514';
  end if;

  -- Delete existing slots for draft tournament
  delete from private.blueprint_slots
  where tournament_id = p_tournament_id;

  -- Validate and insert new slots
  for slot_elem in select * from jsonb_array_elements(p_slots)
  loop
    s_num := (slot_elem->>'slot_number')::integer;
    eq_id := (slot_elem->>'equivalence_group_id')::uuid;
    t_limit := coalesce((slot_elem->>'time_limit_seconds')::integer, 15);

    if s_num is null or s_num < 1 or s_num > tournament_rec.question_count then
      raise exception 'invalid slot number %', s_num using errcode = '22023';
    end if;

    if eq_id is null or not exists (
      select 1 from private.equivalence_groups eg where eg.id = eq_id and eg.is_active
    ) then
      raise exception 'invalid or archived equivalence group for slot %', s_num using errcode = '22023';
    end if;

    if t_limit < 3 or t_limit > 300 then
      raise exception 'time limit for slot % must be between 3 and 300 seconds', s_num using errcode = '22023';
    end if;

    insert into private.blueprint_slots (
      tournament_id, slot_number, equivalence_group_id, time_limit_seconds, created_by
    ) values (
      p_tournament_id, s_num, eq_id, t_limit, auth.uid()
    );
  end loop;

  perform private.record_admin_audit(
    'BLUEPRINT_SLOTS_CONFIGURED',
    'TOURNAMENT',
    p_tournament_id,
    null,
    jsonb_build_object('slot_count', provided_count, 'slots', p_slots),
    'Configured tournament blueprint slots'
  );

  return true;
end;
$$;

-- 2. Get Tournament Blueprint Details & Pool Depth RPC
create or replace function api.admin_get_tournament_blueprint(p_tournament_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tournament_rec private.tournaments%rowtype;
  season_rec private.seasons%rowtype;
  slots_json jsonb;
  categories_json jsonb;
  groups_json jsonb;
  insufficient_depth_count integer := 0;
  configured_slot_count integer := 0;
begin
  if not private.is_admin() then
    raise exception 'admin authorization required' using errcode = '42501';
  end if;

  select * into tournament_rec
  from private.tournaments t
  where t.id = p_tournament_id and t.archived_at is null;

  if not found then
    raise exception 'tournament not found' using errcode = 'P0002';
  end if;

  select * into season_rec
  from private.seasons s
  where s.id = tournament_rec.season_id;

  -- Configured Slots with Pool Health Info
  select
    coalesce(jsonb_agg(s order by (s->>'slot_number')::int asc), '[]'::jsonb),
    count(*),
    coalesce(count(*) filter (where not (s->>'is_valid_depth')::boolean), 0)
  into
    slots_json,
    configured_slot_count,
    insufficient_depth_count
  from (
    select jsonb_build_object(
      'slot_number', bs.slot_number,
      'equivalence_group_id', eg.id,
      'equivalence_group_name', eg.name,
      'category_id', c.id,
      'category_name', c.name,
      'time_limit_seconds', bs.time_limit_seconds,
      'active_questions_count', pool_stat.active_count,
      'is_valid_depth', (pool_stat.active_count >= 2),
      'dominant_difficulty', pool_stat.dom_diff
    ) as s
    from private.blueprint_slots bs
    join private.equivalence_groups eg on eg.id = bs.equivalence_group_id
    join private.categories c on c.id = eg.category_id
    left join lateral (
      select
        count(distinct q.id)::int as active_count,
        (
          select v.difficulty::text
          from private.question_versions v
          where v.equivalence_group_id = eg.id and v.is_active
          limit 1
        ) as dom_diff
      from private.questions q
      join private.question_versions v on v.id = q.current_version_id
      where v.equivalence_group_id = eg.id
        and q.is_active
        and q.archived_at is null
        and v.is_active
    ) pool_stat on true
    where bs.tournament_id = p_tournament_id
  ) slots_sub;

  -- Available Categories
  select coalesce(jsonb_agg(c order by c.name asc), '[]'::jsonb)
  into categories_json
  from (
    select id, name, slug from private.categories where is_active
  ) c;

  -- Available Equivalence Groups with Active Question Counts
  select coalesce(jsonb_agg(g order by (g->>'category_name') asc, (g->>'name') asc), '[]'::jsonb)
  into groups_json
  from (
    select
      eg.id,
      eg.name,
      c.id as category_id,
      c.name as category_name,
      coalesce(count(distinct q.id) filter (where q.is_active and q.archived_at is null and v.is_active), 0)::int as active_questions_count,
      coalesce((count(distinct q.id) filter (where q.is_active and q.archived_at is null and v.is_active) >= 2), false) as is_usable_depth
    from private.equivalence_groups eg
    join private.categories c on c.id = eg.category_id
    left join private.question_versions v on v.equivalence_group_id = eg.id
    left join private.questions q on q.id = v.question_id and q.current_version_id = v.id
    where eg.is_active and c.is_active
    group by eg.id, eg.name, c.id, c.name
  ) g;

  return jsonb_build_object(
    'tournament', jsonb_build_object(
      'id', tournament_rec.id,
      'name', tournament_rec.name,
      'slug', tournament_rec.slug,
      'season_id', season_rec.id,
      'season_name', season_rec.name,
      'question_count', tournament_rec.question_count,
      'attempt_duration_seconds', tournament_rec.attempt_duration_seconds,
      'opens_at', tournament_rec.opens_at,
      'latest_start_at', tournament_rec.latest_start_at,
      'closes_at', tournament_rec.closes_at,
      'results_release_at', tournament_rec.results_release_at,
      'is_published', (tournament_rec.published_at is not null),
      'published_at', tournament_rec.published_at
    ),
    'slots', slots_json,
    'taxonomy', jsonb_build_object(
      'categories', categories_json,
      'equivalence_groups', groups_json
    ),
    'validation', jsonb_build_object(
      'is_complete', (configured_slot_count = tournament_rec.question_count),
      'can_publish', (
        tournament_rec.published_at is null and
        configured_slot_count = tournament_rec.question_count and
        insufficient_depth_count = 0
      ),
      'missing_slots_count', greatest(0, tournament_rec.question_count - configured_slot_count),
      'insufficient_depth_count', insufficient_depth_count
    )
  );
end;
$$;

-- 3. List Tournament Attempts with Fair Play Infractions RPC
create or replace function api.admin_list_tournament_attempts(p_tournament_id uuid)
returns table (
  attempt_id uuid,
  tournament_id uuid,
  tournament_name text,
  player_user_id uuid,
  player_name text,
  player_email text,
  status text,
  started_at timestamptz,
  expires_at timestamptz,
  completed_at timestamptz,
  current_slot_number integer,
  raw_score integer,
  manual_adjustment integer,
  final_score integer,
  correct_count integer,
  total_time_ms integer,
  fairplay_infractions_count bigint,
  latest_infraction_type text,
  latest_infraction_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admin authorization required' using errcode = '42501';
  end if;

  return query
  select
    a.id as attempt_id,
    t.id as tournament_id,
    t.name as tournament_name,
    p.user_id as player_user_id,
    p.display_name as player_name,
    p.email as player_email,
    a.status::text,
    a.started_at,
    a.expires_at,
    a.completed_at,
    a.current_slot_number,
    a.raw_score,
    a.manual_adjustment,
    a.final_score,
    coalesce((select count(*)::int from private.attempt_questions aq where aq.attempt_id = a.id and aq.is_correct), 0) as correct_count,
    coalesce((select sum(aq.response_ms)::int from private.attempt_questions aq where aq.attempt_id = a.id and aq.is_correct), 0) as total_time_ms,
    coalesce(fp.infraction_count, 0)::bigint as fairplay_infractions_count,
    fp.latest_type as latest_infraction_type,
    fp.latest_at as latest_infraction_at
  from private.attempts a
  join private.tournaments t on t.id = a.tournament_id
  join private.profiles p on p.user_id = a.player_user_id
  left join lateral (
    select
      count(*)::bigint as infraction_count,
      (select ae.event_type::text from private.anticheat_events ae where ae.attempt_id = a.id order by ae.occurred_at desc limit 1) as latest_type,
      (select ae.occurred_at from private.anticheat_events ae where ae.attempt_id = a.id order by ae.occurred_at desc limit 1) as latest_at
    from private.anticheat_events ae
    where ae.attempt_id = a.id
  ) fp on true
  where a.tournament_id = p_tournament_id
  order by a.final_score desc, a.started_at asc;
end;
$$;

-- 4. Force Close Tournament RPC
create or replace function api.admin_force_close_tournament(
  p_tournament_id uuid,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  tournament_rec private.tournaments%rowtype;
  now_at timestamptz := clock_timestamp();
begin
  if not private.is_admin() then
    raise exception 'admin authorization required' using errcode = '42501';
  end if;

  if nullif(btrim(p_reason), '') is null then
    raise exception 'force close reason is required' using errcode = '22023';
  end if;

  select * into tournament_rec
  from private.tournaments t
  where t.id = p_tournament_id and t.archived_at is null
  for update;

  if not found then
    raise exception 'tournament not found' using errcode = 'P0002';
  end if;

  if tournament_rec.force_closed_at is not null then
    return true;
  end if;

  update private.tournaments
  set force_closed_at = now_at
  where id = p_tournament_id;

  -- Auto expire any remaining in-progress attempts
  update private.attempts
  set status = 'TIMED_OUT'
  where tournament_id = p_tournament_id and status = 'IN_PROGRESS';

  perform private.record_admin_audit(
    'TOURNAMENT_FORCE_CLOSED',
    'TOURNAMENT',
    p_tournament_id,
    jsonb_build_object('force_closed_at', null),
    jsonb_build_object('force_closed_at', now_at),
    btrim(p_reason)
  );

  return true;
end;
$$;

-- 5. Disqualify Attempt RPC
create or replace function api.admin_disqualify_attempt(
  p_attempt_id uuid,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  attempt_rec private.attempts%rowtype;
begin
  if not private.is_admin() then
    raise exception 'admin authorization required' using errcode = '42501';
  end if;

  if nullif(btrim(p_reason), '') is null then
    raise exception 'disqualification reason is required' using errcode = '22023';
  end if;

  select * into attempt_rec
  from private.attempts a
  where a.id = p_attempt_id
  for update;

  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;

  update private.attempts
  set status = 'DISQUALIFIED',
      manual_adjustment = -raw_score
  where id = p_attempt_id;

  perform private.record_admin_audit(
    'ATTEMPT_DISQUALIFIED',
    'ATTEMPT',
    p_attempt_id,
    jsonb_build_object('previous_status', attempt_rec.status),
    jsonb_build_object('new_status', 'DISQUALIFIED'),
    btrim(p_reason)
  );

  return true;
end;
$$;

create or replace function api.admin_list_audit_log(p_limit integer default 100)
returns table (
  id bigint,
  actor_user_id uuid,
  actor_name text,
  action_type text,
  target_type text,
  target_id uuid,
  previous_value jsonb,
  new_value jsonb,
  reason text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admin authorization required' using errcode = '42501';
  end if;

  return query
  select
    l.id,
    l.actor_user_id,
    p.display_name as actor_name,
    l.action_type,
    l.target_type,
    l.target_id,
    l.previous_value,
    l.new_value,
    l.reason,
    l.created_at
  from private.admin_audit_log l
  left join private.profiles p on p.user_id = l.actor_user_id
  order by l.created_at desc
  limit coalesce(p_limit, 100);
end;
$$;

grant execute on function api.admin_configure_blueprint_slots(uuid, jsonb) to authenticated;
grant execute on function api.admin_get_tournament_blueprint(uuid) to authenticated;
grant execute on function api.admin_list_tournament_attempts(uuid) to authenticated;
grant execute on function api.admin_force_close_tournament(uuid, text) to authenticated;
grant execute on function api.admin_disqualify_attempt(uuid, text) to authenticated;
grant execute on function api.admin_list_audit_log(integer) to authenticated;
