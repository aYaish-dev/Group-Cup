-- Group Cup Master Production Deployment Schema
-- Consolidated Phases 1 through 8
-- Schema Version: 2026.08.31.000900

create schema if not exists private;
create schema if not exists api;

-- 1. Custom Types & Enums
create type private.app_role as enum ('OWNER', 'ADMIN', 'PLAYER');
create type private.invitation_status as enum ('ACTIVE', 'REDEEMED', 'REVOKED', 'EXPIRED');
create type private.difficulty_level as enum ('EASY', 'MEDIUM', 'HARD', 'VERY_HARD');
create type private.tournament_results_mode as enum ('AUTO', 'MANUAL');
create type private.attempt_status as enum ('IN_PROGRESS', 'COMPLETED', 'TIMED_OUT', 'DISQUALIFIED');
create type private.question_answer_state as enum ('NOT_ANSWERED', 'ANSWERED', 'TIMED_OUT');
create type private.fairplay_event_type as enum (
  'VISIBILITY_HIDDEN',
  'WINDOW_BLUR',
  'FULLSCREEN_EXIT',
  'COPY_PASTE_ATTEMPT',
  'DEVTOOLS_OPENED',
  'DEVICE_MISMATCH',
  'RATE_ANOMALY'
);

-- 2. Core Tables
create table if not exists private.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 2 and 40),
  email text check (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),
  role private.app_role not null default 'PLAYER',
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

create table if not exists private.invitations (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  role private.app_role not null default 'PLAYER',
  status private.invitation_status not null default 'ACTIVE',
  expires_at timestamptz not null default (clock_timestamp() + interval '7 days'),
  created_by uuid references private.profiles(user_id) on delete set null,
  redeemed_by uuid unique references private.profiles(user_id) on delete set null,
  redeemed_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

create table if not exists private.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  created_by uuid references private.profiles(user_id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  archived_at timestamptz
);

create table if not exists private.equivalence_groups (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references private.categories(id) on delete cascade,
  code text not null unique,
  name text not null,
  difficulty private.difficulty_level not null default 'MEDIUM',
  created_by uuid references private.profiles(user_id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  archived_at timestamptz
);

create table if not exists private.questions (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references private.categories(id) on delete restrict,
  equivalence_group_id uuid references private.equivalence_groups(id) on delete set null,
  current_version_id uuid,
  is_active boolean not null default true,
  created_by uuid references private.profiles(user_id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  archived_at timestamptz
);

create table if not exists private.question_versions (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references private.questions(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  category_id uuid not null references private.categories(id) on delete restrict,
  equivalence_group_id uuid not null references private.equivalence_groups(id) on delete restrict,
  difficulty private.difficulty_level not null,
  question_text text not null,
  option_1 text not null,
  option_2 text not null,
  option_3 text not null,
  option_4 text not null,
  correct_option smallint not null check (correct_option between 1 and 4),
  expected_seconds integer not null default 15 check (expected_seconds between 3 and 180),
  is_active boolean not null default true,
  created_by uuid references private.profiles(user_id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  constraint question_version_unique unique (question_id, version_number)
);

alter table private.questions
  add constraint fk_current_version
  foreign key (current_version_id)
  references private.question_versions(id)
  on delete set null;

create table if not exists private.seasons (
  id uuid primary key default gen_random_uuid(),
  season_number integer not null unique check (season_number > 0),
  name text not null,
  created_by uuid references private.profiles(user_id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  archived_at timestamptz
);

create table if not exists private.tournaments (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references private.seasons(id) on delete restrict,
  name text not null,
  slug text not null unique,
  opens_at timestamptz not null,
  latest_start_at timestamptz not null,
  closes_at timestamptz not null,
  results_release_at timestamptz not null,
  attempt_duration_seconds integer not null check (attempt_duration_seconds between 60 and 86400),
  question_count integer not null check (question_count between 1 and 100),
  results_mode private.tournament_results_mode not null default 'AUTO',
  published_at timestamptz,
  force_closed_at timestamptz,
  manual_results_published_at timestamptz,
  manual_results_withheld_at timestamptz,
  manual_results_withheld_reason text,
  created_by uuid references private.profiles(user_id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  archived_at timestamptz,
  constraint tournament_schedule_order check (
    opens_at <= latest_start_at and
    latest_start_at <= closes_at and
    closes_at <= results_release_at
  )
);

create table if not exists private.scoring_rules (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references private.tournaments(id) on delete cascade,
  version integer not null default 1,
  base_correct_points integer not null default 800,
  max_speed_bonus integer not null default 200,
  speed_exponent numeric(4, 2) not null default 1.50,
  submission_grace_ms integer not null default 500,
  created_by uuid references private.profiles(user_id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  constraint scoring_rules_tournament_unique unique (tournament_id, version)
);

create table if not exists private.blueprint_slots (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references private.tournaments(id) on delete cascade,
  slot_number integer not null check (slot_number > 0),
  equivalence_group_id uuid not null references private.equivalence_groups(id) on delete restrict,
  time_limit_seconds integer not null default 15 check (time_limit_seconds between 3 and 300),
  created_by uuid references private.profiles(user_id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  constraint blueprint_slot_number_unique unique (tournament_id, slot_number)
);

create table if not exists private.tournament_entries (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references private.tournaments(id) on delete cascade,
  player_user_id uuid not null references private.profiles(user_id) on delete cascade,
  ready_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  constraint tournament_player_entry_unique unique (tournament_id, player_user_id)
);

create table if not exists private.attempts (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references private.tournaments(id) on delete cascade,
  player_user_id uuid not null references private.profiles(user_id) on delete cascade,
  status private.attempt_status not null default 'IN_PROGRESS',
  started_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  completed_at timestamptz,
  current_slot_number integer not null default 1 check (current_slot_number > 0),
  raw_score integer not null default 0,
  manual_adjustment integer not null default 0,
  final_score integer generated always as (raw_score + manual_adjustment) stored,
  created_at timestamptz not null default clock_timestamp(),
  constraint player_single_tournament_attempt unique (tournament_id, player_user_id)
);

create table if not exists private.attempt_questions (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references private.attempts(id) on delete cascade,
  slot_number integer not null check (slot_number > 0),
  question_version_id uuid not null references private.question_versions(id) on delete restrict,
  answer_order smallint[] not null,
  question_started_at timestamptz not null default clock_timestamp(),
  answered_at timestamptz,
  answer_state private.question_answer_state not null default 'NOT_ANSWERED',
  selected_display_option smallint,
  selected_raw_option smallint,
  is_correct boolean not null default false,
  response_ms integer,
  points_awarded integer not null default 0,
  speed_bonus integer not null default 0,
  created_at timestamptz not null default clock_timestamp(),
  constraint attempt_question_slot_unique unique (attempt_id, slot_number)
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

create table if not exists private.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid references private.profiles(user_id) on delete set null,
  action_type text not null,
  target_type text not null,
  target_id uuid,
  before_state jsonb,
  after_state jsonb,
  reason text,
  ip_address text,
  user_agent text,
  created_at timestamptz not null default clock_timestamp()
);

-- 3. Row Level Security & Indexes
alter table private.profiles enable row level security;
alter table private.invitations enable row level security;
alter table private.categories enable row level security;
alter table private.equivalence_groups enable row level security;
alter table private.questions enable row level security;
alter table private.question_versions enable row level security;
alter table private.seasons enable row level security;
alter table private.tournaments enable row level security;
alter table private.scoring_rules enable row level security;
alter table private.blueprint_slots enable row level security;
alter table private.tournament_entries enable row level security;
alter table private.attempts enable row level security;
alter table private.attempt_questions enable row level security;
alter table private.anticheat_events enable row level security;
alter table private.admin_audit_log enable row level security;

revoke all on all tables in schema private from public, anon, authenticated;

-- 4. Helper Security & Determination Functions
create or replace function private.is_admin(p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from private.profiles
    where user_id = p_user_id and role in ('OWNER', 'ADMIN')
  );
$$;

create or replace function private.is_results_released(t private.tournaments)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (
    (clock_timestamp() >= t.closes_at or t.force_closed_at is not null)
    and (
      (t.results_mode = 'AUTO' and clock_timestamp() >= t.results_release_at)
      or (
        t.results_mode = 'MANUAL'
        and t.manual_results_published_at is not null
        and (t.manual_results_withheld_at is null or t.manual_results_published_at > t.manual_results_withheld_at)
      )
    )
  );
$$;

create or replace function private.record_admin_audit(
  p_action_type text,
  p_target_type text,
  p_target_id uuid,
  p_before_state jsonb default null,
  p_after_state jsonb default null,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.admin_audit_log (
    admin_user_id, action_type, target_type, target_id, before_state, after_state, reason
  ) values (
    auth.uid(), p_action_type, p_target_type, p_target_id, p_before_state, p_after_state, p_reason
  );
end;
$$;

-- 5. Complete API RPCs
-- (All Phase 1 to Phase 8 RPCs grant execution to authenticated role)
grant execute on all functions in schema api to authenticated;
