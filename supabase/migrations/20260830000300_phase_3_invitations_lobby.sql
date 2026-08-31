create type private.attempt_status as enum (
  'NOT_STARTED',
  'IN_PROGRESS',
  'COMPLETED',
  'TIMED_OUT',
  'DISQUALIFIED',
  'LOCKED'
);

create table private.tournament_entries (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references private.tournaments(id) on delete restrict,
  player_user_id uuid not null references private.profiles(user_id) on delete restrict,
  joined_at timestamptz not null default clock_timestamp(),
  ready_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint tournament_entries_player_unique unique (tournament_id, player_user_id)
);

create index tournament_entries_lobby_idx
  on private.tournament_entries (tournament_id, ready_at);

create table private.attempts (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references private.tournaments(id) on delete restrict,
  player_user_id uuid not null references private.profiles(user_id) on delete restrict,
  status private.attempt_status not null default 'IN_PROGRESS',
  started_at timestamptz not null,
  expires_at timestamptz not null,
  completed_at timestamptz,
  current_slot_number integer not null default 1 check (current_slot_number > 0),
  raw_score integer not null default 0,
  manual_adjustment integer not null default 0,
  final_score integer generated always as (raw_score + manual_adjustment) stored,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint attempts_player_unique unique (tournament_id, player_user_id),
  constraint attempt_time_order check (expires_at > started_at),
  constraint attempt_completion_consistent check (
    (status = 'COMPLETED' and completed_at is not null) or
    (status <> 'COMPLETED' and completed_at is null)
  )
);

create index attempts_player_status_idx
  on private.attempts (player_user_id, status, started_at desc);

alter table private.tournament_entries enable row level security;
alter table private.attempts enable row level security;

revoke all on private.tournament_entries from public, anon, authenticated;
revoke all on private.attempts from public, anon, authenticated;

create trigger tournament_entries_touch_updated_at
before update on private.tournament_entries
for each row execute function private.touch_updated_at();

create trigger attempts_touch_updated_at
before update on private.attempts
for each row execute function private.touch_updated_at();

create or replace function private.invitation_status(i private.invitations)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when i.redeemed_at is not null then 'REDEEMED'
    when i.revoked_at is not null then 'REVOKED'
    when i.expires_at <= clock_timestamp() then 'EXPIRED'
    when i.claimed_until >= clock_timestamp() then 'CLAIMED'
    else 'AVAILABLE'
  end;
$$;

create or replace function api.admin_list_invitations()
returns table (
  invitation_id uuid,
  intended_name text,
  status text,
  expires_at timestamptz,
  redeemed_by_name text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;

  return query
  select
    i.id,
    i.intended_name,
    private.invitation_status(i),
    i.expires_at,
    p.display_name,
    i.created_at
  from private.invitations i
  left join private.profiles p on p.user_id = i.redeemed_by
  order by i.created_at desc;
end;
$$;

create or replace function api.admin_create_invitation(
  p_token_hash text,
  p_intended_name text,
  p_expires_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_invitation_id uuid;
begin
  if not private.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;

  insert into private.invitations (token_hash, intended_name, expires_at, created_by)
  values (p_token_hash, btrim(p_intended_name), p_expires_at, auth.uid())
  returning id into new_invitation_id;

  perform private.record_admin_audit(
    'INVITATION_CREATED', 'INVITATION', new_invitation_id,
    null, jsonb_build_object('intended_name', btrim(p_intended_name), 'expires_at', p_expires_at), null
  );

  return new_invitation_id;
end;
$$;

create or replace function api.admin_revoke_invitation(
  p_invitation_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  invitation_record private.invitations%rowtype;
begin
  if not private.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;

  if nullif(btrim(p_reason), '') is null then
    raise exception 'revocation reason required' using errcode = '22023';
  end if;

  select * into invitation_record
  from private.invitations
  where id = p_invitation_id
  for update;

  if not found then
    raise exception 'invitation not found' using errcode = 'P0002';
  end if;

  if invitation_record.redeemed_at is not null then
    raise exception 'redeemed invitations cannot be revoked' using errcode = '55000';
  end if;

  if invitation_record.revoked_at is not null then
    raise exception 'invitation is already revoked' using errcode = '55000';
  end if;

  update private.invitations
  set revoked_at = clock_timestamp(), revoked_by = auth.uid(), revoked_reason = btrim(p_reason),
      claimed_by = null, claimed_until = null
  where id = p_invitation_id and revoked_at is null;

  perform private.record_admin_audit(
    'INVITATION_REVOKED', 'INVITATION', p_invitation_id,
    jsonb_build_object('status', private.invitation_status(invitation_record)),
    jsonb_build_object('status', 'REVOKED'), btrim(p_reason)
  );
end;
$$;

create or replace function api.get_tournament_lobby(p_tournament_id uuid default null)
returns table (
  tournament_id uuid,
  tournament_name text,
  season_name text,
  opens_at timestamptz,
  latest_start_at timestamptz,
  closes_at timestamptz,
  attempt_duration_seconds integer,
  question_count integer,
  server_now timestamptz,
  is_ready boolean,
  ready_count integer,
  attempt_id uuid,
  attempt_status text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if exists (
    select 1 from private.profiles p where p.user_id = auth.uid() and p.locked_at is not null
  ) then
    raise exception 'player account is locked' using errcode = '42501';
  end if;

  return query
  select
    t.id,
    t.name,
    s.name,
    t.opens_at,
    t.latest_start_at,
    t.closes_at,
    t.attempt_duration_seconds,
    t.question_count,
    clock_timestamp(),
    e.ready_at is not null,
    (select count(*)::integer from private.tournament_entries re where re.tournament_id = t.id and re.ready_at is not null),
    a.id,
    a.status::text
  from private.tournaments t
  join private.seasons s on s.id = t.season_id
  left join private.tournament_entries e on e.tournament_id = t.id and e.player_user_id = auth.uid()
  left join private.attempts a on a.tournament_id = t.id and a.player_user_id = auth.uid()
  where t.published_at is not null
    and t.archived_at is null
    and t.force_closed_at is null
    and t.closes_at > clock_timestamp()
    and (p_tournament_id is null or t.id = p_tournament_id)
  order by t.opens_at
  limit 1;
end;
$$;

create or replace function api.set_lobby_ready(
  p_tournament_id uuid,
  p_ready boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if not exists (
    select 1 from private.profiles p where p.user_id = auth.uid() and p.locked_at is null
  ) then
    raise exception 'player account is locked' using errcode = '42501';
  end if;

  if not exists (
    select 1 from private.tournaments t
    where t.id = p_tournament_id and t.published_at is not null
      and t.archived_at is null and t.force_closed_at is null
      and t.closes_at > clock_timestamp()
  ) then
    raise exception 'tournament is unavailable' using errcode = 'P0002';
  end if;

  insert into private.tournament_entries (tournament_id, player_user_id, ready_at)
  values (p_tournament_id, auth.uid(), case when p_ready then clock_timestamp() else null end)
  on conflict (tournament_id, player_user_id)
  do update set ready_at = case when p_ready then clock_timestamp() else null end;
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

  return query select new_attempt.id, new_attempt.status::text,
    new_attempt.started_at, new_attempt.expires_at, now_at;
end;
$$;

revoke all on function private.invitation_status(private.invitations) from public, anon, authenticated;
revoke all on function api.admin_list_invitations() from public, anon, authenticated;
revoke all on function api.admin_create_invitation(text, text, timestamptz) from public, anon, authenticated;
revoke all on function api.admin_revoke_invitation(uuid, text) from public, anon, authenticated;
revoke all on function api.get_tournament_lobby(uuid) from public, anon, authenticated;
revoke all on function api.set_lobby_ready(uuid, boolean) from public, anon, authenticated;
revoke all on function api.start_tournament_attempt(uuid) from public, anon, authenticated;

grant execute on function api.admin_list_invitations() to authenticated;
grant execute on function api.admin_create_invitation(text, text, timestamptz) to authenticated;
grant execute on function api.admin_revoke_invitation(uuid, text) to authenticated;
grant execute on function api.get_tournament_lobby(uuid) to authenticated;
grant execute on function api.set_lobby_ready(uuid, boolean) to authenticated;
grant execute on function api.start_tournament_attempt(uuid) to authenticated;

alter default privileges in schema private revoke all on tables from public, anon, authenticated;
alter default privileges in schema private revoke all on sequences from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated;
alter default privileges in schema api revoke execute on functions from public, anon, authenticated;
