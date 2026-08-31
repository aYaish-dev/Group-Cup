-- Phase 6: Anti-Cheat Telemetry, Fair Play Auditing, Season Championship & Player Profiles

-- 1. Anti-Cheat Telemetry & Fair Play Infrastructure
create type private.fairplay_event_type as enum (
  'VISIBILITY_HIDDEN',     -- Tab switched or browser minimized
  'WINDOW_BLUR',           -- Focused outside browser window
  'FULLSCREEN_EXIT',       -- Player exited full screen mode
  'COPY_PASTE_ATTEMPT',    -- Clipboard copy/paste attempt
  'DEVTOOLS_OPENED',       -- Devtools shortcut or inspect attempted
  'DEVICE_MISMATCH',       -- IP or User-Agent anomaly mid-attempt
  'RATE_ANOMALY'           -- Suspicious answer frequency
);

create table if not exists private.anticheat_events (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references private.attempts(id) on delete cascade,
  player_user_id uuid not null references private.profiles(user_id) on delete cascade,
  event_type private.fairplay_event_type not null,
  slot_number integer check (slot_number > 0),
  metadata jsonb not null default '{}'::jsonb,
  ip_address text,
  user_agent text,
  occurred_at timestamptz not null default clock_timestamp(),
  created_at timestamptz not null default clock_timestamp()
);

create index if not exists anticheat_events_attempt_idx on private.anticheat_events (attempt_id, occurred_at asc);
create index if not exists anticheat_events_player_idx on private.anticheat_events (player_user_id, occurred_at desc);

alter table private.anticheat_events enable row level security;
revoke all on private.anticheat_events from public, anon, authenticated;

-- Record Anti-Cheat Telemetry RPC
create or replace function api.record_gameplay_telemetry(
  p_attempt_id uuid,
  p_event_type text,
  p_slot_number integer default null,
  p_metadata jsonb default '{}'::jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  attempt_rec private.attempts%rowtype;
  parsed_event_type private.fairplay_event_type;
begin
  select * into attempt_rec
  from private.attempts a
  where a.id = p_attempt_id and a.player_user_id = auth.uid();

  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;

  if attempt_rec.status <> 'IN_PROGRESS' then
    return false;
  end if;

  begin
    parsed_event_type := p_event_type::private.fairplay_event_type;
  exception
    when invalid_text_representation then
      raise exception 'invalid telemetry event type' using errcode = '22023';
  end;

  insert into private.anticheat_events (
    attempt_id, player_user_id, event_type, slot_number, metadata, occurred_at
  ) values (
    p_attempt_id, auth.uid(), parsed_event_type, p_slot_number, coalesce(p_metadata, '{}'::jsonb), clock_timestamp()
  );

  return true;
end;
$$;

-- Admin List Fair Play Reports RPC
create or replace function api.admin_list_fairplay_reports(p_tournament_id uuid default null)
returns table (
  event_id uuid,
  tournament_id uuid,
  tournament_name text,
  attempt_id uuid,
  player_user_id uuid,
  player_name text,
  event_type text,
  slot_number integer,
  metadata jsonb,
  occurred_at timestamptz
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
    ae.id as event_id,
    t.id as tournament_id,
    t.name as tournament_name,
    a.id as attempt_id,
    p.user_id as player_user_id,
    p.display_name as player_name,
    ae.event_type::text,
    ae.slot_number,
    ae.metadata,
    ae.occurred_at
  from private.anticheat_events ae
  join private.attempts a on a.id = ae.attempt_id
  join private.tournaments t on t.id = a.tournament_id
  join private.profiles p on p.user_id = ae.player_user_id
  where (p_tournament_id is null or t.id = p_tournament_id)
  order by ae.occurred_at desc;
end;
$$;

-- 2. Season Championship Standings RPC
create or replace function api.get_season_standings(p_season_id uuid default null)
returns table (
  season_id uuid,
  season_name text,
  season_number integer,
  rank bigint,
  user_id uuid,
  display_name text,
  total_points integer,
  tournaments_played bigint,
  tournaments_won bigint,
  podium_finishes bigint,
  correct_count bigint,
  total_questions bigint,
  accuracy_percentage numeric,
  total_time_ms bigint,
  is_you boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  target_season_id uuid := p_season_id;
  target_season_name text;
  target_season_number integer;
begin
  if target_season_id is null then
    select s.id, s.name, s.season_number
    into target_season_id, target_season_name, target_season_number
    from private.seasons s
    where s.archived_at is null
    order by s.season_number desc
    limit 1;
  else
    select s.id, s.name, s.season_number
    into target_season_id, target_season_name, target_season_number
    from private.seasons s
    where s.id = target_season_id;
  end if;

  if target_season_id is null then
    return;
  end if;

  return query
  with released_tournaments as (
    select t.id as tournament_id, t.name as tournament_name
    from private.tournaments t
    where t.season_id = target_season_id
      and t.archived_at is null
      and private.is_results_released(t)
  ),
  attempt_stats as (
    select
      a.tournament_id,
      a.id as attempt_id,
      a.player_user_id,
      a.final_score,
      a.started_at,
      coalesce(count(aq.id) filter (where aq.is_correct), 0) as correct_count,
      coalesce(count(aq.id), 0) as total_questions,
      coalesce(sum(aq.response_ms) filter (where aq.is_correct), 0)::bigint as correct_time_ms
    from private.attempts a
    join released_tournaments rt on rt.tournament_id = a.tournament_id
    left join private.attempt_questions aq on aq.attempt_id = a.id
    group by a.tournament_id, a.id, a.player_user_id, a.final_score, a.started_at
  ),
  ranked_tournament_attempts as (
    select
      ast.*,
      dense_rank() over (
        partition by ast.tournament_id
        order by
          ast.final_score desc,
          ast.correct_count desc,
          ast.correct_time_ms asc,
          ast.started_at asc
      ) as tournament_rank
    from attempt_stats ast
  ),
  player_aggregates as (
    select
      rta.player_user_id,
      coalesce(sum(rta.final_score), 0)::integer as agg_total_points,
      count(distinct rta.tournament_id)::bigint as agg_tournaments_played,
      coalesce(count(*) filter (where rta.tournament_rank = 1), 0)::bigint as agg_tournaments_won,
      coalesce(count(*) filter (where rta.tournament_rank <= 3), 0)::bigint as agg_podium_finishes,
      coalesce(sum(rta.correct_count), 0)::bigint as agg_correct_count,
      coalesce(sum(rta.total_questions), 0)::bigint as agg_total_questions,
      case
        when sum(rta.total_questions) > 0 then
          round((sum(rta.correct_count)::numeric / sum(rta.total_questions)::numeric) * 100, 1)
        else 0.0
      end as agg_accuracy_percentage,
      coalesce(sum(rta.correct_time_ms), 0)::bigint as agg_total_time_ms
    from ranked_tournament_attempts rta
    group by rta.player_user_id
  )
  select
    target_season_id as season_id,
    target_season_name as season_name,
    target_season_number as season_number,
    dense_rank() over (
      order by
        pa.agg_total_points desc,
        pa.agg_tournaments_won desc,
        pa.agg_accuracy_percentage desc,
        pa.agg_total_time_ms asc
    ) as rank,
    p.user_id,
    p.display_name,
    pa.agg_total_points as total_points,
    pa.agg_tournaments_played as tournaments_played,
    pa.agg_tournaments_won as tournaments_won,
    pa.agg_podium_finishes as podium_finishes,
    pa.agg_correct_count as correct_count,
    pa.agg_total_questions as total_questions,
    pa.agg_accuracy_percentage as accuracy_percentage,
    pa.agg_total_time_ms as total_time_ms,
    (p.user_id = auth.uid()) as is_you
  from player_aggregates pa
  join private.profiles p on p.user_id = pa.player_user_id
  order by rank asc, p.display_name asc;
end;
$$;

-- 3. Player Profile RPC (with proper CTE scope & unreleased results masking)
create or replace function api.get_player_profile(p_user_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  target_user_id uuid := coalesce(p_user_id, auth.uid());
  caller_id uuid := auth.uid();
  is_caller_admin boolean;
  profile_rec private.profiles%rowtype;
  result jsonb;
  career_points integer := 0;
  tournaments_played bigint := 0;
  tournaments_won bigint := 0;
  podium_finishes bigint := 0;
  total_correct bigint := 0;
  total_questions bigint := 0;
  accuracy_rate numeric := 0.0;
  best_score integer := 0;
  avg_speed_ms integer := 0;
  calculated_global_rank bigint := 1;
  badges_json jsonb := '[]'::jsonb;
  history_json jsonb := '[]'::jsonb;
  has_perfect_tournament boolean := false;
  has_speed_demon boolean := false;
begin
  if target_user_id is null then
    raise exception 'user id required' using errcode = '22023';
  end if;

  select * into profile_rec
  from private.profiles
  where user_id = target_user_id;

  if not found then
    raise exception 'profile not found' using errcode = 'P0002';
  end if;

  is_caller_admin := private.is_admin(caller_id);

  -- Career Tournament Aggregation (Only across released tournaments)
  with released_tournaments as (
    select t.id as tournament_id, t.name as tournament_name, t.opens_at, t.closes_at, s.name as season_name
    from private.tournaments t
    join private.seasons s on s.id = t.season_id
    where t.archived_at is null
      and private.is_results_released(t)
  ),
  all_player_tournament_stats as (
    select
      a.tournament_id,
      a.player_user_id,
      a.final_score,
      a.started_at,
      a.status as attempt_status,
      coalesce(count(aq.id) filter (where aq.is_correct), 0) as correct_count,
      coalesce(count(aq.id), 0) as total_questions,
      coalesce(sum(aq.response_ms) filter (where aq.is_correct), 0)::bigint as correct_time_ms,
      coalesce(avg(aq.response_ms) filter (where aq.is_correct), 0)::bigint as avg_correct_time_ms
    from private.attempts a
    join released_tournaments rt on rt.tournament_id = a.tournament_id
    left join private.attempt_questions aq on aq.attempt_id = a.id
    group by a.tournament_id, a.player_user_id, a.final_score, a.started_at, a.status
  ),
  ranked_tournaments as (
    select
      apts.*,
      dense_rank() over (
        partition by apts.tournament_id
        order by
          apts.final_score desc,
          apts.correct_count desc,
          apts.correct_time_ms asc,
          apts.started_at asc
      ) as tournament_rank,
      count(*) over (partition by apts.tournament_id) as total_tournament_players
    from all_player_tournament_stats apts
  ),
  global_all_players as (
    select
      rt.player_user_id,
      sum(rt.final_score) as total_points,
      count(*) filter (where rt.tournament_rank = 1) as wins,
      dense_rank() over (
        order by coalesce(sum(rt.final_score), 0) desc, coalesce(count(*) filter (where rt.tournament_rank = 1), 0) desc
      ) as calculated_rank
    from ranked_tournaments rt
    group by rt.player_user_id
  )
  select
    coalesce(sum(rt.final_score), 0)::integer,
    count(*)::bigint,
    coalesce(count(*) filter (where rt.tournament_rank = 1), 0)::bigint,
    coalesce(count(*) filter (where rt.tournament_rank <= 3), 0)::bigint,
    coalesce(sum(rt.correct_count), 0)::bigint,
    coalesce(sum(rt.total_questions), 0)::bigint,
    coalesce(max(rt.final_score), 0)::integer,
    coalesce(avg(rt.avg_correct_time_ms) filter (where rt.correct_count > 0), 0)::integer,
    coalesce(bool_or(rt.total_questions > 0 and rt.correct_count = rt.total_questions), false),
    coalesce(bool_or(rt.correct_count > 0 and rt.avg_correct_time_ms < 4000), false),
    coalesce((select gap.calculated_rank from global_all_players gap where gap.player_user_id = target_user_id), 1)
  into
    career_points,
    tournaments_played,
    tournaments_won,
    podium_finishes,
    total_correct,
    total_questions,
    best_score,
    avg_speed_ms,
    has_perfect_tournament,
    has_speed_demon,
    calculated_global_rank
  from ranked_tournaments rt
  where rt.player_user_id = target_user_id;

  if total_questions > 0 then
    accuracy_rate := round((total_correct::numeric / total_questions::numeric) * 100, 1);
  else
    accuracy_rate := 0.0;
  end if;

  -- Build Badges
  badges_json := jsonb_build_array(
    jsonb_build_object(
      'id', 'FIRST_STEP',
      'name', 'First Step',
      'description', 'Participated in at least one tournament',
      'icon', 'flag',
      'unlocked', (tournaments_played >= 1)
    ),
    jsonb_build_object(
      'id', 'CHAMPION',
      'name', 'Tournament Champion',
      'description', 'Won 1st place in an official tournament',
      'icon', 'emoji_events',
      'unlocked', (tournaments_won >= 1)
    ),
    jsonb_build_object(
      'id', 'PODIUM_REGULAR',
      'name', 'Podium Finisher',
      'description', 'Finished top 3 in 2 or more tournaments',
      'icon', 'military_tech',
      'unlocked', (podium_finishes >= 2)
    ),
    jsonb_build_object(
      'id', 'SHARPSHOOTER',
      'name', 'Sharpshooter',
      'description', 'Maintained 80%+ overall question accuracy',
      'icon', 'gps_fixed',
      'unlocked', (total_questions >= 5 and accuracy_rate >= 80.0)
    ),
    jsonb_build_object(
      'id', 'SPEED_DEMON',
      'name', 'Speed Demon',
      'description', 'Answered correct questions with under 4.0s average time',
      'icon', 'bolt',
      'unlocked', (coalesce(has_speed_demon, false))
    ),
    jsonb_build_object(
      'id', 'PERFECTIONIST',
      'name', 'Perfectionist',
      'description', 'Completed a tournament with 100% correct answers',
      'icon', 'verified',
      'unlocked', (coalesce(has_perfect_tournament, false))
    ),
    jsonb_build_object(
      'id', 'VETERAN',
      'name', 'Tournament Veteran',
      'description', 'Competed in 3 or more tournaments',
      'icon', 'workspace_premium',
      'unlocked', (tournaments_played >= 3)
    )
  );

  -- Build Tournament History (with strict masking for unreleased tournaments)
  select coalesce(jsonb_agg(h order by (h->>'played_at') desc), '[]'::jsonb)
  into history_json
  from (
    select jsonb_build_object(
      'tournament_id', t.id,
      'tournament_name', t.name,
      'season_name', s.name,
      'played_at', a.started_at,
      'rank', case when private.is_results_released(t) then r.tournament_rank else null end,
      'total_players', case when private.is_results_released(t) then r.total_players else null end,
      'final_score', case when private.is_results_released(t) then a.final_score else null end,
      'raw_score', case when private.is_results_released(t) then a.raw_score else null end,
      'manual_adjustment', case when private.is_results_released(t) then a.manual_adjustment else null end,
      'correct_count', case when private.is_results_released(t) then (select count(*) from private.attempt_questions aq where aq.attempt_id = a.id and aq.is_correct) else null end,
      'question_count', t.question_count,
      'status', a.status,
      'results_released', private.is_results_released(t)
    ) as h
    from private.attempts a
    join private.tournaments t on t.id = a.tournament_id
    join private.seasons s on s.id = t.season_id
    left join lateral (
      select
        dense_rank() over (
          partition by a_all.tournament_id
          order by a_all.final_score desc, a_all.started_at asc
        ) as tournament_rank,
        count(*) over (partition by a_all.tournament_id) as total_players
      from private.attempts a_all
      where a_all.tournament_id = a.tournament_id
    ) r on true
    where a.player_user_id = target_user_id
      and t.archived_at is null
  ) history_sub;

  result := jsonb_build_object(
    'profile', jsonb_build_object(
      'user_id', profile_rec.user_id,
      'display_name', profile_rec.display_name,
      'email', case when (target_user_id = caller_id or is_caller_admin) then profile_rec.email else null end,
      'role', profile_rec.role,
      'created_at', profile_rec.created_at
    ),
    'career_stats', jsonb_build_object(
      'global_rank', calculated_global_rank,
      'total_points', career_points,
      'tournaments_played', tournaments_played,
      'tournaments_won', tournaments_won,
      'podium_finishes', podium_finishes,
      'win_rate', case when tournaments_played > 0 then round((tournaments_won::numeric / tournaments_played::numeric) * 100, 1) else 0.0 end,
      'accuracy_percentage', accuracy_rate,
      'best_score', best_score,
      'average_response_ms', avg_speed_ms
    ),
    'badges', badges_json,
    'tournament_history', history_json
  );

  return result;
end;
$$;

-- 4. Dynamic Dashboard Summary RPC (with strict masking for unreleased tournaments)
create or replace function api.get_dashboard_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  profile_rec private.profiles%rowtype;
  now_at timestamptz := clock_timestamp();
  active_tournament_json jsonb := null;
  player_profile_json jsonb;
  recent_events_json jsonb := '[]'::jsonb;
  season_preview_json jsonb := '[]'::jsonb;
  active_season_id uuid;
begin
  select * into profile_rec
  from private.profiles
  where user_id = caller_id;

  if found then
    player_profile_json := api.get_player_profile(caller_id);
  else
    player_profile_json := null;
  end if;

  -- Resolve Active or Upcoming Tournament
  select jsonb_build_object(
    'id', t.id,
    'name', t.name,
    'slug', t.slug,
    'opens_at', t.opens_at,
    'latest_start_at', t.latest_start_at,
    'closes_at', t.closes_at,
    'results_release_at', t.results_release_at,
    'question_count', t.question_count,
    'attempt_duration_seconds', t.attempt_duration_seconds,
    'results_mode', t.results_mode,
    'results_released', private.is_results_released(t),
    'is_open_now', (now_at >= t.opens_at and now_at < t.closes_at),
    'player_entry', (
      select jsonb_build_object(
        'is_ready', (te.ready_at is not null),
        'attempt_id', a.id,
        'attempt_status', a.status,
        'current_slot_number', a.current_slot_number,
        'final_score', case when private.is_results_released(t) then a.final_score else null end
      )
      from private.tournament_entries te
      left join private.attempts a on a.tournament_id = te.tournament_id and a.player_user_id = te.player_user_id
      where te.tournament_id = t.id and te.player_user_id = caller_id
    )
  )
  into active_tournament_json
  from private.tournaments t
  where t.published_at is not null
    and t.archived_at is null
    and now_at <= (t.results_release_at + interval '1 day')
  order by
    case
      when now_at >= t.opens_at and now_at < t.closes_at then 1
      when now_at < t.opens_at then 2
      else 3
    end,
    t.opens_at asc
  limit 1;

  -- Recent Events (Past 3 Tournaments with masked scores for unreleased results)
  select coalesce(jsonb_agg(e order by (e->>'closes_at') desc), '[]'::jsonb)
  into recent_events_json
  from (
    select jsonb_build_object(
      'tournament_id', t.id,
      'tournament_name', t.name,
      'season_name', s.name,
      'closes_at', t.closes_at,
      'results_released', private.is_results_released(t),
      'player_attempt', (
        select jsonb_build_object(
          'rank', case when private.is_results_released(t) then (
            select count(*) + 1
            from private.attempts a_other
            where a_other.tournament_id = t.id
              and a_other.final_score > a.final_score
          ) else null end,
          'final_score', case when private.is_results_released(t) then a.final_score else null end,
          'status', a.status
        )
        from private.attempts a
        where a.tournament_id = t.id and a.player_user_id = caller_id
      )
    ) as e
    from private.tournaments t
    join private.seasons s on s.id = t.season_id
    where t.published_at is not null
      and t.archived_at is null
    order by t.closes_at desc
    limit 3
  ) events_sub;

  -- Top 3 Season Preview
  select s.id into active_season_id
  from private.seasons s
  where s.archived_at is null
  order by s.season_number desc
  limit 1;

  if active_season_id is not null then
    select coalesce(jsonb_agg(sp order by (sp->>'rank')::int asc), '[]'::jsonb)
    into season_preview_json
    from (
      select jsonb_build_object(
        'rank', ss.rank,
        'user_id', ss.user_id,
        'display_name', ss.display_name,
        'total_points', ss.total_points,
        'tournaments_won', ss.tournaments_won,
        'is_you', ss.is_you
      ) as sp
      from api.get_season_standings(active_season_id) ss
      limit 3
    ) sp_sub;
  end if;

  return jsonb_build_object(
    'player_profile', player_profile_json,
    'active_tournament', active_tournament_json,
    'recent_events', recent_events_json,
    'season_leaderboard_preview', season_preview_json,
    'server_now', now_at
  );
end;
$$;

grant execute on function api.record_gameplay_telemetry(uuid, text, integer, jsonb) to authenticated;
grant execute on function api.admin_list_fairplay_reports(uuid) to authenticated;
grant execute on function api.get_season_standings(uuid) to authenticated;
grant execute on function api.get_player_profile(uuid) to authenticated;
grant execute on function api.get_dashboard_summary() to authenticated;
