begin;

select plan(14);

select has_table('private', 'categories', 'categories table exists');
select has_table('private', 'equivalence_groups', 'equivalence groups table exists');
select has_table('private', 'questions', 'questions table exists');
select has_table('private', 'question_versions', 'question versions table exists');
select has_table('private', 'tournaments', 'tournaments table exists');
select has_table('private', 'blueprint_slots', 'blueprint slots table exists');

select ok(
  (select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'private' and c.relname = 'question_versions'),
  'question versions have row level security enabled'
);
select ok(
  (select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'private' and c.relname = 'tournaments'),
  'tournaments have row level security enabled'
);
select ok(
  not has_table_privilege('authenticated', 'private.question_versions', 'SELECT'),
  'authenticated users cannot read correct answers directly'
);
select ok(
  has_function_privilege('authenticated', 'api.admin_create_question(text,text,text,text,text,smallint,uuid,text,uuid,integer)', 'EXECUTE'),
  'authenticated role can reach admin question RPC for internal authorization'
);

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select lives_ok(
  $$select api.admin_create_question(
    'In which year did Apollo 11 land on the Moon?',
    '1969', '1965', '1971', '1968', 1::smallint,
    '10000000-0000-4000-8000-000000000002'::uuid, 'EASY',
    '20000000-0000-4000-8000-000000000001'::uuid, 12
  )$$,
  'an owner can create a versioned question'
);
reset role;

select ok(
  exists (select 1 from private.admin_audit_log where action_type = 'QUESTION_CREATED'),
  'question creation is written to the audit log'
);

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select throws_ok(
  $$select api.admin_create_question(
    'A player must not create this question',
    'One', 'Two', 'Three', 'Four', 1::smallint,
    '10000000-0000-4000-8000-000000000002'::uuid, 'EASY',
    '20000000-0000-4000-8000-000000000001'::uuid, 12
  )$$,
  '42501',
  'admin access required',
  'a player cannot create questions'
);
reset role;

select is(
  (select count(*)::integer from private.questions),
  1,
  'rejected player mutation created no question'
);

select * from finish();
rollback;
