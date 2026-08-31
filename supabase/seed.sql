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
