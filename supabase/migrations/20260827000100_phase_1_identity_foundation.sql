create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
create schema if not exists api;

revoke all on schema private from public, anon, authenticated;
revoke all on schema api from public;
grant usage on schema api to anon, authenticated, service_role;

create type private.platform_role as enum ('OWNER', 'ADMIN', 'PLAYER');
create type private.invitation_status as enum ('AVAILABLE', 'CLAIMED', 'REDEEMED', 'REVOKED', 'EXPIRED');

create table private.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  email text not null check (char_length(email) between 3 and 254),
  role private.platform_role not null default 'PLAYER',
  locked_at timestamptz,
  locked_reason text,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint profile_lock_reason_required check (locked_at is null or nullif(btrim(locked_reason), '') is not null)
);

create unique index profiles_email_unique_idx on private.profiles (lower(email));

create table private.seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  season_number integer not null check (season_number > 0),
  starts_at timestamptz,
  ends_at timestamptz,
  archived_at timestamptz,
  created_by uuid references private.profiles(user_id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint seasons_number_unique unique (season_number),
  constraint season_date_order check (ends_at is null or starts_at is null or ends_at > starts_at)
);

create table private.invitations (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  intended_name text not null check (char_length(btrim(intended_name)) between 1 and 80),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  revoked_by uuid references private.profiles(user_id) on delete restrict,
  revoked_reason text,
  claimed_by uuid,
  claimed_until timestamptz,
  redeemed_by uuid unique references auth.users(id) on delete restrict,
  redeemed_at timestamptz,
  created_by uuid references private.profiles(user_id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  constraint invitation_expiry_after_creation check (expires_at > created_at),
  constraint invitation_revocation_reason_required check (revoked_at is null or nullif(btrim(revoked_reason), '') is not null),
  constraint invitation_claim_is_complete check ((claimed_by is null) = (claimed_until is null)),
  constraint invitation_redemption_is_complete check ((redeemed_by is null) = (redeemed_at is null))
);

create index invitations_availability_idx
  on private.invitations (expires_at)
  where revoked_at is null and redeemed_at is null;

create table private.admin_audit_log (
  id bigint generated always as identity primary key,
  actor_user_id uuid references private.profiles(user_id) on delete restrict,
  action_type text not null check (char_length(btrim(action_type)) between 1 and 100),
  target_type text not null check (char_length(btrim(target_type)) between 1 and 80),
  target_id uuid,
  previous_value jsonb,
  new_value jsonb,
  reason text,
  created_at timestamptz not null default clock_timestamp()
);

create index admin_audit_target_idx on private.admin_audit_log (target_type, target_id, created_at desc);
create index admin_audit_actor_idx on private.admin_audit_log (actor_user_id, created_at desc);

create table private.rate_limit_buckets (
  subject_key text not null,
  action_key text not null,
  window_started_at timestamptz not null,
  request_count integer not null default 1 check (request_count > 0),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (subject_key, action_key, window_started_at)
);

alter table private.profiles enable row level security;
alter table private.seasons enable row level security;
alter table private.invitations enable row level security;
alter table private.admin_audit_log enable row level security;
alter table private.rate_limit_buckets enable row level security;

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all sequences in schema private from public, anon, authenticated;

create or replace function private.touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

create trigger profiles_touch_updated_at
before update on private.profiles
for each row execute function private.touch_updated_at();

create trigger seasons_touch_updated_at
before update on private.seasons
for each row execute function private.touch_updated_at();

create or replace function private.prevent_audit_mutation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'audit log is append-only';
end;
$$;

create trigger admin_audit_log_immutable
before update or delete on private.admin_audit_log
for each row execute function private.prevent_audit_mutation();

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
  );
$$;

create or replace function private.is_owner(p_user_id uuid default auth.uid())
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
      and p.role = 'OWNER'
      and p.locked_at is null
  );
$$;

create or replace function api.get_my_profile()
returns table (
  user_id uuid,
  display_name text,
  role private.platform_role,
  is_locked boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  return query
  select p.user_id, p.display_name, p.role, p.locked_at is not null
  from private.profiles p
  where p.user_id = auth.uid();
end;
$$;

create or replace function api.list_seasons()
returns table (
  id uuid,
  name text,
  season_number integer,
  starts_at timestamptz,
  ends_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  return query
  select s.id, s.name, s.season_number, s.starts_at, s.ends_at
  from private.seasons s
  where s.archived_at is null
  order by s.season_number desc;
end;
$$;

create or replace function api.claim_invitation(p_claim_id uuid, p_token_hash text)
returns table (invitation_id uuid, intended_name text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() <> 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;

  return query
  update private.invitations i
  set claimed_by = p_claim_id,
      claimed_until = clock_timestamp() + interval '2 minutes'
  where i.token_hash = p_token_hash
    and i.revoked_at is null
    and i.redeemed_at is null
    and i.expires_at > clock_timestamp()
    and (i.claimed_by is null or i.claimed_until < clock_timestamp() or i.claimed_by = p_claim_id)
  returning i.id, i.intended_name;
end;
$$;

create or replace function api.release_invitation_claim(p_claim_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() <> 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;

  update private.invitations
  set claimed_by = null, claimed_until = null
  where claimed_by = p_claim_id and redeemed_at is null;
end;
$$;

create or replace function api.complete_invitation(
  p_claim_id uuid,
  p_user_id uuid,
  p_email text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  claimed_invitation private.invitations%rowtype;
begin
  if auth.role() <> 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;

  select * into claimed_invitation
  from private.invitations i
  where i.claimed_by = p_claim_id
    and i.claimed_until >= clock_timestamp()
    and i.revoked_at is null
    and i.redeemed_at is null
  for update;

  if not found then
    raise exception 'invitation claim unavailable' using errcode = 'P0002';
  end if;

  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'auth user does not exist' using errcode = '23503';
  end if;

  insert into private.profiles (user_id, display_name, email, role)
  values (p_user_id, claimed_invitation.intended_name, lower(p_email), 'PLAYER');

  update private.invitations
  set redeemed_by = p_user_id,
      redeemed_at = clock_timestamp(),
      claimed_by = null,
      claimed_until = null
  where id = claimed_invitation.id;

  insert into private.admin_audit_log (
    actor_user_id, action_type, target_type, target_id, new_value
  ) values (
    null,
    'INVITATION_REDEEMED',
    'INVITATION',
    claimed_invitation.id,
    jsonb_build_object('player_user_id', p_user_id)
  );
end;
$$;

create or replace function api.consume_rate_limit(
  p_subject_key text,
  p_action_key text,
  p_window_seconds integer,
  p_max_requests integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  bucket_start timestamptz;
  current_count integer;
begin
  if auth.role() not in ('authenticated', 'service_role') then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if p_window_seconds < 1 or p_max_requests < 1 then
    raise exception 'invalid rate limit configuration' using errcode = '22023';
  end if;

  bucket_start := to_timestamp(
    floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds
  );

  insert into private.rate_limit_buckets (
    subject_key, action_key, window_started_at, request_count
  ) values (
    p_subject_key, p_action_key, bucket_start, 1
  )
  on conflict (subject_key, action_key, window_started_at)
  do update set
    request_count = private.rate_limit_buckets.request_count + 1,
    updated_at = clock_timestamp()
  returning request_count into current_count;

  return current_count <= p_max_requests;
end;
$$;

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on all functions in schema api from public, anon, authenticated;

grant execute on function private.is_admin(uuid) to authenticated, service_role;
grant execute on function private.is_owner(uuid) to authenticated, service_role;
grant execute on function api.get_my_profile() to authenticated;
grant execute on function api.list_seasons() to authenticated;
grant execute on function api.consume_rate_limit(text, text, integer, integer) to authenticated, service_role;
grant execute on function api.claim_invitation(uuid, text) to service_role;
grant execute on function api.release_invitation_claim(uuid) to service_role;
grant execute on function api.complete_invitation(uuid, uuid, text) to service_role;

alter default privileges in schema private revoke all on tables from public, anon, authenticated;
alter default privileges in schema private revoke all on sequences from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated;
alter default privileges in schema api revoke execute on functions from public, anon, authenticated;
