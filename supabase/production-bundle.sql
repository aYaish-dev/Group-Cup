-- =========================================================================
-- GROUP CUP — COMPLETE PRODUCTION DATABASE SCHEMA BUNDLE
-- Generated: 2026-08-30T23:28:05.863Z
-- =========================================================================

-- -------------------------------------------------------------------------
-- MIGRATION: 20260827000100_phase_1_identity_foundation.sql
-- -------------------------------------------------------------------------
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


-- -------------------------------------------------------------------------
-- MIGRATION: 20260827000200_phase_2_tournaments_questions.sql
-- -------------------------------------------------------------------------
create type private.question_difficulty as enum ('EASY', 'MEDIUM', 'HARD', 'VERY_HARD');
create type private.tournament_results_mode as enum ('AUTO', 'MANUAL');

create table private.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  slug text not null check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  is_active boolean not null default true,
  created_by uuid references private.profiles(user_id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint categories_name_unique unique (name),
  constraint categories_slug_unique unique (slug)
);

create table private.equivalence_groups (
  id uuid primary key default gen_random_uuid(),
  code text not null check (code ~ '^[A-Z0-9]+(?:-[A-Z0-9]+)*$'),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  category_id uuid not null references private.categories(id) on delete restrict,
  difficulty private.question_difficulty not null,
  description text,
  is_active boolean not null default true,
  created_by uuid references private.profiles(user_id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint equivalence_groups_code_unique unique (code)
);

create index equivalence_groups_filter_idx
  on private.equivalence_groups (category_id, difficulty, is_active);

create table private.questions (
  id uuid primary key default gen_random_uuid(),
  current_version_id uuid,
  is_active boolean not null default true,
  archived_at timestamptz,
  created_by uuid references private.profiles(user_id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

create table private.question_versions (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references private.questions(id) on delete restrict,
  version integer not null check (version > 0),
  question_text text not null check (char_length(btrim(question_text)) between 5 and 2000),
  option_1 text not null check (char_length(btrim(option_1)) between 1 and 500),
  option_2 text not null check (char_length(btrim(option_2)) between 1 and 500),
  option_3 text not null check (char_length(btrim(option_3)) between 1 and 500),
  option_4 text not null check (char_length(btrim(option_4)) between 1 and 500),
  correct_option smallint not null check (correct_option between 1 and 4),
  category_id uuid not null references private.categories(id) on delete restrict,
  difficulty private.question_difficulty not null,
  equivalence_group_id uuid references private.equivalence_groups(id) on delete restrict,
  expected_seconds integer not null default 15 check (expected_seconds between 3 and 300),
  is_active boolean not null default true,
  is_frozen boolean not null default false,
  supersedes_version_id uuid references private.question_versions(id) on delete restrict,
  created_by uuid references private.profiles(user_id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  constraint question_versions_number_unique unique (question_id, version),
  constraint question_versions_identity_unique unique (question_id, id),
  constraint question_options_are_distinct check (
    lower(btrim(option_1)) <> lower(btrim(option_2)) and
    lower(btrim(option_1)) <> lower(btrim(option_3)) and
    lower(btrim(option_1)) <> lower(btrim(option_4)) and
    lower(btrim(option_2)) <> lower(btrim(option_3)) and
    lower(btrim(option_2)) <> lower(btrim(option_4)) and
    lower(btrim(option_3)) <> lower(btrim(option_4))
  )
);

alter table private.questions
  add constraint questions_current_version_fk
  foreign key (id, current_version_id)
  references private.question_versions(question_id, id)
  on delete restrict;

create index question_versions_pool_idx
  on private.question_versions (equivalence_group_id, is_active, is_frozen);
create index question_versions_filter_idx
  on private.question_versions (category_id, difficulty, is_active);

create table private.tournaments (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references private.seasons(id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  slug text not null check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  opens_at timestamptz not null,
  latest_start_at timestamptz not null,
  closes_at timestamptz not null,
  results_release_at timestamptz not null,
  attempt_duration_seconds integer not null check (attempt_duration_seconds between 60 and 14400),
  question_count integer not null check (question_count between 1 and 100),
  results_mode private.tournament_results_mode not null default 'AUTO',
  published_at timestamptz,
  manual_results_published_at timestamptz,
  results_withheld_at timestamptz,
  force_closed_at timestamptz,
  archived_at timestamptz,
  created_by uuid references private.profiles(user_id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint tournaments_slug_unique unique (slug),
  constraint tournament_time_order check (
    opens_at < latest_start_at and
    latest_start_at <= closes_at and
    closes_at <= results_release_at and
    latest_start_at + make_interval(secs => attempt_duration_seconds) <= closes_at
  )
);

create index tournaments_schedule_idx on private.tournaments (opens_at, closes_at);

create table private.scoring_rules (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references private.tournaments(id) on delete restrict,
  version integer not null check (version > 0),
  base_correct_points integer not null default 800 check (base_correct_points >= 0),
  max_speed_bonus integer not null default 200 check (max_speed_bonus >= 0),
  speed_exponent numeric(5, 2) not null default 1.50 check (speed_exponent > 0),
  submission_grace_ms integer not null default 500 check (submission_grace_ms between 0 and 5000),
  wrong_points integer not null default 0,
  unanswered_points integer not null default 0,
  is_current boolean not null default true,
  created_by uuid references private.profiles(user_id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  constraint scoring_rules_version_unique unique (tournament_id, version)
);

create unique index scoring_rules_one_current_idx
  on private.scoring_rules (tournament_id)
  where is_current;

create table private.blueprint_slots (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references private.tournaments(id) on delete restrict,
  slot_number integer not null check (slot_number > 0),
  equivalence_group_id uuid not null references private.equivalence_groups(id) on delete restrict,
  time_limit_seconds integer not null check (time_limit_seconds between 3 and 300),
  created_by uuid references private.profiles(user_id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint blueprint_slot_number_unique unique (tournament_id, slot_number)
);

alter table private.categories enable row level security;
alter table private.equivalence_groups enable row level security;
alter table private.questions enable row level security;
alter table private.question_versions enable row level security;
alter table private.tournaments enable row level security;
alter table private.scoring_rules enable row level security;
alter table private.blueprint_slots enable row level security;

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all sequences in schema private from public, anon, authenticated;

create trigger categories_touch_updated_at
before update on private.categories
for each row execute function private.touch_updated_at();

create trigger equivalence_groups_touch_updated_at
before update on private.equivalence_groups
for each row execute function private.touch_updated_at();

create trigger questions_touch_updated_at
before update on private.questions
for each row execute function private.touch_updated_at();

create trigger tournaments_touch_updated_at
before update on private.tournaments
for each row execute function private.touch_updated_at();

create trigger blueprint_slots_touch_updated_at
before update on private.blueprint_slots
for each row execute function private.touch_updated_at();

create or replace function private.prevent_frozen_question_version_mutation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if old.is_frozen then
    raise exception 'frozen question versions are immutable' using errcode = '55000';
  end if;
  return new;
end;
$$;

create trigger question_versions_guard_frozen
before update or delete on private.question_versions
for each row execute function private.prevent_frozen_question_version_mutation();

create or replace function private.record_admin_audit(
  p_action_type text,
  p_target_type text,
  p_target_id uuid,
  p_previous_value jsonb,
  p_new_value jsonb,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.admin_audit_log (
    actor_user_id,
    action_type,
    target_type,
    target_id,
    previous_value,
    new_value,
    reason
  ) values (
    auth.uid(),
    p_action_type,
    p_target_type,
    p_target_id,
    p_previous_value,
    p_new_value,
    p_reason
  );
end;
$$;

create or replace function private.validate_question_pool(
  p_category_id uuid,
  p_difficulty private.question_difficulty,
  p_equivalence_group_id uuid
)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_equivalence_group_id is not null and not exists (
    select 1
    from private.equivalence_groups g
    where g.id = p_equivalence_group_id
      and g.category_id = p_category_id
      and g.difficulty = p_difficulty
      and g.is_active
  ) then
    raise exception 'equivalence group does not match category and difficulty' using errcode = '23514';
  end if;
end;
$$;

create or replace function api.admin_list_questions(
  p_search text default null,
  p_category_id uuid default null,
  p_difficulty text default null,
  p_equivalence_group_id uuid default null,
  p_active boolean default null
)
returns table (
  question_id uuid,
  version_id uuid,
  version integer,
  question_text text,
  option_1 text,
  option_2 text,
  option_3 text,
  option_4 text,
  correct_option smallint,
  category_id uuid,
  category_name text,
  difficulty text,
  equivalence_group_id uuid,
  equivalence_group_code text,
  expected_seconds integer,
  is_active boolean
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
    q.id,
    v.id,
    v.version,
    v.question_text,
    v.option_1,
    v.option_2,
    v.option_3,
    v.option_4,
    v.correct_option,
    v.category_id,
    c.name,
    v.difficulty::text,
    v.equivalence_group_id,
    g.code,
    v.expected_seconds,
    q.is_active and v.is_active
  from private.questions q
  join private.question_versions v on v.id = q.current_version_id
  join private.categories c on c.id = v.category_id
  left join private.equivalence_groups g on g.id = v.equivalence_group_id
  where q.archived_at is null
    and (p_search is null or v.question_text ilike '%' || p_search || '%')
    and (p_category_id is null or v.category_id = p_category_id)
    and (p_difficulty is null or v.difficulty::text = upper(p_difficulty))
    and (p_equivalence_group_id is null or v.equivalence_group_id = p_equivalence_group_id)
    and (p_active is null or (q.is_active and v.is_active) = p_active)
  order by q.updated_at desc;
end;
$$;

create or replace function api.admin_list_question_taxonomy()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name)
      from private.categories c
      where c.is_active
    ), '[]'::jsonb),
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id,
        'code', g.code,
        'name', g.name,
        'categoryId', g.category_id,
        'difficulty', g.difficulty::text
      ) order by g.code)
      from private.equivalence_groups g
      where g.is_active
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function api.admin_create_question(
  p_question_text text,
  p_option_1 text,
  p_option_2 text,
  p_option_3 text,
  p_option_4 text,
  p_correct_option smallint,
  p_category_id uuid,
  p_difficulty text,
  p_equivalence_group_id uuid,
  p_expected_seconds integer default 15
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_question_id uuid;
  new_version_id uuid;
begin
  if not private.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;

  perform private.validate_question_pool(
    p_category_id,
    upper(p_difficulty)::private.question_difficulty,
    p_equivalence_group_id
  );

  insert into private.questions (created_by)
  values (auth.uid())
  returning id into new_question_id;

  insert into private.question_versions (
    question_id,
    version,
    question_text,
    option_1,
    option_2,
    option_3,
    option_4,
    correct_option,
    category_id,
    difficulty,
    equivalence_group_id,
    expected_seconds,
    created_by
  ) values (
    new_question_id,
    1,
    btrim(p_question_text),
    btrim(p_option_1),
    btrim(p_option_2),
    btrim(p_option_3),
    btrim(p_option_4),
    p_correct_option,
    p_category_id,
    upper(p_difficulty)::private.question_difficulty,
    p_equivalence_group_id,
    p_expected_seconds,
    auth.uid()
  ) returning id into new_version_id;

  update private.questions
  set current_version_id = new_version_id
  where id = new_question_id;

  perform private.record_admin_audit(
    'QUESTION_CREATED',
    'QUESTION',
    new_question_id,
    null,
    jsonb_build_object('version_id', new_version_id, 'version', 1),
    null
  );

  return new_question_id;
end;
$$;

create or replace function api.admin_create_question_version(
  p_question_id uuid,
  p_question_text text,
  p_option_1 text,
  p_option_2 text,
  p_option_3 text,
  p_option_4 text,
  p_correct_option smallint,
  p_category_id uuid,
  p_difficulty text,
  p_equivalence_group_id uuid,
  p_expected_seconds integer,
  p_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_version private.question_versions%rowtype;
  new_version_id uuid;
  new_version_number integer;
begin
  if not private.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;

  select v.* into current_version
  from private.questions q
  join private.question_versions v on v.id = q.current_version_id
  where q.id = p_question_id and q.archived_at is null
  for update of q;

  if not found then
    raise exception 'question not found' using errcode = 'P0002';
  end if;

  perform private.validate_question_pool(
    p_category_id,
    upper(p_difficulty)::private.question_difficulty,
    p_equivalence_group_id
  );
  new_version_number := current_version.version + 1;

  insert into private.question_versions (
    question_id, version, question_text,
    option_1, option_2, option_3, option_4,
    correct_option, category_id, difficulty, equivalence_group_id,
    expected_seconds, supersedes_version_id, created_by
  ) values (
    p_question_id, new_version_number, btrim(p_question_text),
    btrim(p_option_1), btrim(p_option_2), btrim(p_option_3), btrim(p_option_4),
    p_correct_option, p_category_id, upper(p_difficulty)::private.question_difficulty, p_equivalence_group_id,
    p_expected_seconds, current_version.id, auth.uid()
  ) returning id into new_version_id;

  update private.questions
  set current_version_id = new_version_id
  where id = p_question_id;

  perform private.record_admin_audit(
    'QUESTION_VERSION_CREATED', 'QUESTION', p_question_id,
    jsonb_build_object('version_id', current_version.id, 'version', current_version.version),
    jsonb_build_object('version_id', new_version_id, 'version', new_version_number),
    p_reason
  );

  return new_version_id;
end;
$$;

create or replace function api.admin_set_question_active(
  p_question_id uuid,
  p_active boolean,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous_active boolean;
begin
  if not private.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;

  update private.questions
  set is_active = p_active
  where id = p_question_id and archived_at is null
  returning not p_active into previous_active;

  if not found then
    raise exception 'question not found' using errcode = 'P0002';
  end if;

  perform private.record_admin_audit(
    case when p_active then 'QUESTION_ENABLED' else 'QUESTION_DISABLED' end,
    'QUESTION', p_question_id,
    jsonb_build_object('is_active', previous_active),
    jsonb_build_object('is_active', p_active),
    p_reason
  );
end;
$$;

create or replace function api.admin_create_tournament(
  p_season_id uuid,
  p_name text,
  p_slug text,
  p_opens_at timestamptz,
  p_latest_start_at timestamptz,
  p_closes_at timestamptz,
  p_results_release_at timestamptz,
  p_attempt_duration_seconds integer,
  p_question_count integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_tournament_id uuid;
begin
  if not private.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;

  insert into private.tournaments (
    season_id, name, slug, opens_at, latest_start_at, closes_at,
    results_release_at, attempt_duration_seconds, question_count, created_by
  ) values (
    p_season_id, btrim(p_name), lower(btrim(p_slug)), p_opens_at, p_latest_start_at,
    p_closes_at, p_results_release_at, p_attempt_duration_seconds,
    p_question_count, auth.uid()
  ) returning id into new_tournament_id;

  insert into private.scoring_rules (tournament_id, version, created_by)
  values (new_tournament_id, 1, auth.uid());

  perform private.record_admin_audit(
    'TOURNAMENT_CREATED', 'TOURNAMENT', new_tournament_id,
    null, jsonb_build_object('name', btrim(p_name), 'question_count', p_question_count), null
  );

  return new_tournament_id;
end;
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
    select 1
    from private.blueprint_slots s
    where s.tournament_id = p_tournament_id
      and (
        select count(*)
        from private.question_versions v
        join private.questions q on q.id = v.question_id and q.current_version_id = v.id
        where v.equivalence_group_id = s.equivalence_group_id
          and v.is_active and q.is_active and q.archived_at is null
      ) < 2
  ) then
    raise exception 'every blueprint slot needs at least two active equivalent questions' using errcode = '23514';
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
grant execute on function api.admin_list_questions(text, uuid, text, uuid, boolean) to authenticated;
grant execute on function api.admin_list_question_taxonomy() to authenticated;
grant execute on function api.admin_create_question(text, text, text, text, text, smallint, uuid, text, uuid, integer) to authenticated;
grant execute on function api.admin_create_question_version(uuid, text, text, text, text, text, smallint, uuid, text, uuid, integer, text) to authenticated;
grant execute on function api.admin_set_question_active(uuid, boolean, text) to authenticated;
grant execute on function api.admin_create_tournament(uuid, text, text, timestamptz, timestamptz, timestamptz, timestamptz, integer, integer) to authenticated;
grant execute on function api.admin_publish_tournament(uuid) to authenticated;

alter default privileges in schema private revoke all on tables from public, anon, authenticated;
alter default privileges in schema private revoke all on sequences from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated;
alter default privileges in schema api revoke execute on functions from public, anon, authenticated;


-- -------------------------------------------------------------------------
-- MIGRATION: 20260830000300_phase_3_invitations_lobby.sql
-- -------------------------------------------------------------------------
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


-- -------------------------------------------------------------------------
-- MIGRATION: 20260830000400_phase_4_gameplay.sql
-- -------------------------------------------------------------------------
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


-- -------------------------------------------------------------------------
-- MIGRATION: 20260830000500_phase_5_scoring_standings.sql
-- -------------------------------------------------------------------------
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


-- -------------------------------------------------------------------------
-- MIGRATION: 20260831000600_phase_6_season_profile.sql
-- -------------------------------------------------------------------------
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


-- -------------------------------------------------------------------------
-- MIGRATION: 20260831000700_phase_7_blueprint_and_disputes.sql
-- -------------------------------------------------------------------------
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


-- -------------------------------------------------------------------------
-- MIGRATION: 20260831000800_phase_8_analytics_and_realtime.sql
-- -------------------------------------------------------------------------
-- Phase 8: Question Performance Analytics & Realtime Broadcast Infrastructure

-- 1. Question Performance & Difficulty Calibration RPC
create or replace function api.admin_get_question_analytics()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  questions_json jsonb;
  summary_json jsonb;
  total_served bigint := 0;
  total_answers bigint := 0;
  total_correct bigint := 0;
  overall_accuracy numeric := 0.0;
begin
  if not private.is_admin() then
    raise exception 'admin authorization required' using errcode = '42501';
  end if;

  select
    coalesce(count(aq.id), 0),
    coalesce(count(aq.id) filter (where aq.answer_state <> 'NOT_ANSWERED'), 0),
    coalesce(count(aq.id) filter (where aq.is_correct), 0)
  into
    total_served,
    total_answers,
    total_correct
  from private.attempt_questions aq;

  if total_answers > 0 then
    overall_accuracy := round((total_correct::numeric / total_answers::numeric) * 100, 1);
  end if;

  select coalesce(jsonb_agg(q_row order by (q_row->>'times_served')::int desc, (q_row->>'category_name') asc), '[]'::jsonb)
  into questions_json
  from (
    select jsonb_build_object(
      'question_id', q.id,
      'version_id', v.id,
      'question_text', v.question_text,
      'category_id', c.id,
      'category_name', c.name,
      'equivalence_group_id', eg.id,
      'equivalence_group_name', eg.name,
      'difficulty', v.difficulty,
      'expected_seconds', v.expected_seconds,
      'is_active', (q.is_active and v.is_active and q.archived_at is null),
      'times_served', coalesce(q_stat.served_count, 0),
      'times_answered', coalesce(q_stat.answered_count, 0),
      'times_correct', coalesce(q_stat.correct_count, 0),
      'accuracy_percentage', case
        when coalesce(q_stat.answered_count, 0) > 0 then
          round((q_stat.correct_count::numeric / q_stat.answered_count::numeric) * 100, 1)
        else 0.0
      end,
      'average_response_ms', coalesce(q_stat.avg_response_ms, 0),
      'timeout_count', coalesce(q_stat.timeout_count, 0),
      'calibration_flag', case
        when coalesce(q_stat.answered_count, 0) >= 3 and v.difficulty = 'EASY' and (q_stat.correct_count::numeric / q_stat.answered_count::numeric) < 0.40 then 'TOO_HARD'
        when coalesce(q_stat.answered_count, 0) >= 3 and v.difficulty in ('HARD', 'VERY_HARD') and (q_stat.correct_count::numeric / q_stat.answered_count::numeric) > 0.85 then 'TOO_EASY'
        else 'BALANCED'
      end
    ) as q_row
    from private.questions q
    join private.question_versions v on v.id = q.current_version_id
    join private.categories c on c.id = q.category_id
    join private.equivalence_groups eg on eg.id = q.equivalence_group_id
    left join lateral (
      select
        count(aq.id)::int as served_count,
        count(aq.id) filter (where aq.answer_state <> 'NOT_ANSWERED')::int as answered_count,
        count(aq.id) filter (where aq.is_correct)::int as correct_count,
        coalesce(round(avg(aq.response_ms) filter (where aq.answer_state = 'ANSWERED')), 0)::int as avg_response_ms,
        count(aq.id) filter (where aq.answer_state = 'TIMED_OUT')::int as timeout_count
      from private.attempt_questions aq
      where aq.question_version_id = v.id
    ) q_stat on true
    where q.archived_at is null
  ) q_sub;

  summary_json := jsonb_build_object(
    'total_questions_in_bank', (select count(*) from private.questions where archived_at is null),
    'active_questions_count', (select count(*) from private.questions q join private.question_versions v on v.id = q.current_version_id where q.is_active and v.is_active and q.archived_at is null),
    'total_times_served', total_served,
    'total_answers_submitted', total_answers,
    'total_correct_answers', total_correct,
    'overall_accuracy_percentage', overall_accuracy
  );

  return jsonb_build_object(
    'summary', summary_json,
    'questions', questions_json
  );
end;
$$;

grant execute on function api.admin_get_question_analytics() to authenticated;


-- -------------------------------------------------------------------------
-- SEED DATA: seed.sql
-- -------------------------------------------------------------------------
-- Group Cup Master Seed Dataset
-- Schema-correct for actual migration table structures

-- 1. Initial Season
insert into private.seasons (id, season_number, name)
values ('10000000-0000-4000-8000-000000000001', 1, 'Season 1: The Inaugural Cup')
on conflict (id) do nothing;

-- 2. Categories
insert into private.categories (id, name, slug) values
  ('20000000-0000-4000-8000-000000000001', 'General Knowledge', 'general-knowledge'),
  ('20000000-0000-4000-8000-000000000002', 'History', 'history'),
  ('20000000-0000-4000-8000-000000000003', 'Science & Nature', 'science-nature'),
  ('20000000-0000-4000-8000-000000000004', 'Movies & Pop Culture', 'movies-pop-culture'),
  ('20000000-0000-4000-8000-000000000005', 'Geography', 'geography')
on conflict (id) do nothing;

-- 3. Equivalence Groups
insert into private.equivalence_groups (id, category_id, code, name, difficulty) values
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', 'HIS-E-01', 'World War II Milestones', 'EASY'),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', 'SCI-M-01', 'Solar System Astronomy', 'MEDIUM'),
  ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000004', 'POP-E-01', 'Classic Blockbuster Cinema', 'EASY'),
  ('30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000005', 'GEO-H-01', 'Global Capitals & Borders', 'HARD')
on conflict (id) do nothing;

-- 4. Question Bank
-- Group 1: World War II Milestones (EASY) - Variant A
insert into private.questions (id, is_active)
values ('40000000-0000-4000-8000-000000000001', true)
on conflict (id) do nothing;

insert into private.question_versions (
  id, question_id, version, category_id, equivalence_group_id, difficulty,
  question_text, option_1, option_2, option_3, option_4, correct_option, expected_seconds, is_active
) values (
  '50000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 1,
  '20000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000001', 'EASY',
  'In which year did World War II officially conclude?',
  '1945', '1944', '1946', '1939', 1, 15, true
) on conflict (id) do nothing;

update private.questions
set current_version_id = '50000000-0000-4000-8000-000000000001'
where id = '40000000-0000-4000-8000-000000000001';

-- Group 1: Variant B
insert into private.questions (id, is_active)
values ('40000000-0000-4000-8000-000000000002', true)
on conflict (id) do nothing;

insert into private.question_versions (
  id, question_id, version, category_id, equivalence_group_id, difficulty,
  question_text, option_1, option_2, option_3, option_4, correct_option, expected_seconds, is_active
) values (
  '50000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 1,
  '20000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000001', 'EASY',
  'Which operation code name marked the Allied Normandy landings in 1944?',
  'Operation Overlord', 'Operation Barbarossa', 'Operation Market Garden', 'Operation Torch', 1, 15, true
) on conflict (id) do nothing;

update private.questions
set current_version_id = '50000000-0000-4000-8000-000000000002'
where id = '40000000-0000-4000-8000-000000000002';

-- Group 2: Solar System Astronomy (MEDIUM) - Variant A
insert into private.questions (id, is_active)
values ('40000000-0000-4000-8000-000000000003', true)
on conflict (id) do nothing;

insert into private.question_versions (
  id, question_id, version, category_id, equivalence_group_id, difficulty,
  question_text, option_1, option_2, option_3, option_4, correct_option, expected_seconds, is_active
) values (
  '50000000-0000-4000-8000-000000000003', '40000000-0000-4000-8000-000000000003', 1,
  '20000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000002', 'MEDIUM',
  'Which planet in our solar system has the shortest orbital period around the Sun?',
  'Mercury', 'Venus', 'Mars', 'Jupiter', 1, 15, true
) on conflict (id) do nothing;

update private.questions
set current_version_id = '50000000-0000-4000-8000-000000000003'
where id = '40000000-0000-4000-8000-000000000003';

-- Group 2: Variant B
insert into private.questions (id, is_active)
values ('40000000-0000-4000-8000-000000000004', true)
on conflict (id) do nothing;

insert into private.question_versions (
  id, question_id, version, category_id, equivalence_group_id, difficulty,
  question_text, option_1, option_2, option_3, option_4, correct_option, expected_seconds, is_active
) values (
  '50000000-0000-4000-8000-000000000004', '40000000-0000-4000-8000-000000000004', 1,
  '20000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000002', 'MEDIUM',
  'What is the largest moon of Saturn, known for its dense atmosphere and methane lakes?',
  'Titan', 'Enceladus', 'Europa', 'Ganymede', 1, 15, true
) on conflict (id) do nothing;

update private.questions
set current_version_id = '50000000-0000-4000-8000-000000000004'
where id = '40000000-0000-4000-8000-000000000004';

-- Group 3: Classic Blockbuster Cinema (EASY) - Variant A
insert into private.questions (id, is_active)
values ('40000000-0000-4000-8000-000000000005', true)
on conflict (id) do nothing;

insert into private.question_versions (
  id, question_id, version, category_id, equivalence_group_id, difficulty,
  question_text, option_1, option_2, option_3, option_4, correct_option, expected_seconds, is_active
) values (
  '50000000-0000-4000-8000-000000000005', '40000000-0000-4000-8000-000000000005', 1,
  '20000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000003', 'EASY',
  'Which 1997 romantic disaster film directed by James Cameron won 11 Academy Awards?',
  'Titanic', 'Avatar', 'Gladiator', 'Braveheart', 1, 15, true
) on conflict (id) do nothing;

update private.questions
set current_version_id = '50000000-0000-4000-8000-000000000005'
where id = '40000000-0000-4000-8000-000000000005';

-- Group 3: Variant B
insert into private.questions (id, is_active)
values ('40000000-0000-4000-8000-000000000006', true)
on conflict (id) do nothing;

insert into private.question_versions (
  id, question_id, version, category_id, equivalence_group_id, difficulty,
  question_text, option_1, option_2, option_3, option_4, correct_option, expected_seconds, is_active
) values (
  '50000000-0000-4000-8000-000000000006', '40000000-0000-4000-8000-000000000006', 1,
  '20000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000003', 'EASY',
  'Which actor portrayed Neo in the 1999 groundbreaking sci-fi film The Matrix?',
  'Keanu Reeves', 'Laurence Fishburne', 'Hugo Weaving', 'Brad Pitt', 1, 15, true
) on conflict (id) do nothing;

update private.questions
set current_version_id = '50000000-0000-4000-8000-000000000006'
where id = '40000000-0000-4000-8000-000000000006';

-- Group 4: Global Capitals & Borders (HARD) - Variant A
insert into private.questions (id, is_active)
values ('40000000-0000-4000-8000-000000000007', true)
on conflict (id) do nothing;

insert into private.question_versions (
  id, question_id, version, category_id, equivalence_group_id, difficulty,
  question_text, option_1, option_2, option_3, option_4, correct_option, expected_seconds, is_active
) values (
  '50000000-0000-4000-8000-000000000007', '40000000-0000-4000-8000-000000000007', 1,
  '20000000-0000-4000-8000-000000000005', '30000000-0000-4000-8000-000000000004', 'HARD',
  'What is the official federal capital city of the Commonwealth of Australia?',
  'Canberra', 'Sydney', 'Melbourne', 'Brisbane', 1, 15, true
) on conflict (id) do nothing;

update private.questions
set current_version_id = '50000000-0000-4000-8000-000000000007'
where id = '40000000-0000-4000-8000-000000000007';

-- Group 4: Variant B
insert into private.questions (id, is_active)
values ('40000000-0000-4000-8000-000000000008', true)
on conflict (id) do nothing;

insert into private.question_versions (
  id, question_id, version, category_id, equivalence_group_id, difficulty,
  question_text, option_1, option_2, option_3, option_4, correct_option, expected_seconds, is_active
) values (
  '50000000-0000-4000-8000-000000000008', '40000000-0000-4000-8000-000000000008', 1,
  '20000000-0000-4000-8000-000000000005', '30000000-0000-4000-8000-000000000004', 'HARD',
  'Which African nation has three designated capital cities: Pretoria, Cape Town, and Bloemfontein?',
  'South Africa', 'Nigeria', 'Kenya', 'Morocco', 1, 15, true
) on conflict (id) do nothing;

update private.questions
set current_version_id = '50000000-0000-4000-8000-000000000008'
where id = '40000000-0000-4000-8000-000000000008';

-- 5. Dev user profiles
insert into private.profiles (user_id, display_name, email, role)
values
  ('80db340f-a114-4f36-a947-6e1541a2fb3b', 'Platform Owner', 'owner@groupcup.internal', 'OWNER'),
  ('4ef4aa90-4fa2-4145-a0a3-108c1d1a38bc', 'Tournament Admin', 'admin@groupcup.internal', 'ADMIN'),
  ('d483de33-1801-4a51-a597-ed8af692eb9b', 'ShadowSniper', 'player1@groupcup.internal', 'PLAYER')
on conflict (user_id) do update set
  display_name = excluded.display_name,
  email = excluded.email,
  role = excluded.role,
  locked_at = null;

