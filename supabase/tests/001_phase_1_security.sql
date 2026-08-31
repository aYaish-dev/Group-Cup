begin;

select plan(18);

select has_schema('private', 'private schema exists');
select has_schema('api', 'api schema exists');
select has_table('private', 'profiles', 'profiles table exists');
select has_table('private', 'invitations', 'invitations table exists');
select has_table('private', 'seasons', 'seasons table exists');
select has_table('private', 'admin_audit_log', 'admin audit table exists');

select ok(
  (select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'private' and c.relname = 'profiles'),
  'profiles has row level security enabled'
);
select ok(
  (select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'private' and c.relname = 'invitations'),
  'invitations has row level security enabled'
);
select ok(
  (select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'private' and c.relname = 'admin_audit_log'),
  'audit log has row level security enabled'
);

select ok(
  not has_table_privilege('authenticated', 'private.profiles', 'SELECT'),
  'authenticated users cannot select profiles directly'
);
select ok(
  not has_table_privilege('authenticated', 'private.invitations', 'SELECT'),
  'authenticated users cannot select invitations directly'
);

select has_function('api', 'get_my_profile', array[]::text[], 'profile RPC exists');
select ok(
  has_function_privilege('authenticated', 'api.get_my_profile()', 'EXECUTE'),
  'authenticated users can execute their profile RPC'
);
select ok(
  not has_function_privilege('anon', 'api.get_my_profile()', 'EXECUTE'),
  'anonymous users cannot execute the profile RPC'
);
select ok(
  not has_function_privilege('authenticated', 'api.claim_invitation(uuid,text)', 'EXECUTE'),
  'authenticated users cannot claim invitations through the service RPC'
);
select ok(
  has_function_privilege('service_role', 'api.claim_invitation(uuid,text)', 'EXECUTE'),
  'service role can execute invitation claim RPC'
);

insert into private.admin_audit_log (action_type, target_type, target_id)
values ('TEST_ACTION', 'TEST_TARGET', '10000000-0000-4000-8000-000000000001');

select throws_ok(
  $$update private.admin_audit_log set action_type = 'MUTATED' where action_type = 'TEST_ACTION'$$,
  'P0001',
  'audit log is append-only',
  'audit rows cannot be updated'
);

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select results_eq(
  $$select display_name from api.get_my_profile()$$,
  array['Local Player'::text],
  'profile RPC returns only the signed-in player'
);
reset role;

select * from finish();
rollback;
