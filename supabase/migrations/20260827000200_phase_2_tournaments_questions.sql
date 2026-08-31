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
