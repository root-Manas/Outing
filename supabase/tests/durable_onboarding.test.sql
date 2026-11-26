BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions,pg_temp;
SELECT plan(12);
CREATE TEMP TABLE people AS SELECT gen_random_uuid() AS owner_id,gen_random_uuid() AS stranger,
  'u_'||substr(md5(random()::text),1,12) AS handle,
  '+999'||lpad(floor(random()*10000000000)::bigint::text,10,'0') AS phone;
INSERT INTO auth.users(id,raw_user_meta_data)
  SELECT owner_id,jsonb_build_object('contact_phone',phone) FROM people UNION ALL SELECT stranger,'{}'::jsonb FROM people;
GRANT SELECT ON people TO authenticated;
SELECT ok(NOT has_function_privilege('anon','public.get_my_onboarding_state_v1()','execute'),'anonymous requests cannot read session state');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',(SELECT owner_id::text FROM people),true);
SELECT ok(public.get_my_onboarding_state_v1()#>>'{profile,onboarding_completed_at}' IS NULL,'incomplete account has no marker');
SELECT lives_ok('SELECT public.update_my_profile_v1(owner_id,jsonb_build_object(''username'',handle,''age'',22,''gender'',''female'',''city'',''Pune'')) FROM people','save identity');
SELECT ok(public.get_my_onboarding_state_v1()#>>'{profile,onboarding_completed_at}' IS NULL,'interests still required');
SELECT lives_ok('SELECT public.update_my_profile_v1(owner_id,''{"activities":["running"]}''::jsonb) FROM people','saving interests completes onboarding');
CREATE TEMP TABLE saved AS SELECT public.get_my_onboarding_state_v1() AS snapshot;
SELECT ok((snapshot#>>'{profile,onboarding_completed_at}')::timestamptz IS NOT NULL,'marker returned on a fresh read') FROM saved;
SELECT is(snapshot->'activities','[{"activity_id":"running"}]'::jsonb,'persisted interest delivered') FROM saved;
SELECT is(public.get_bootstrap_state_v1()->'profile',snapshot->'profile','full snapshot and login profile agree') FROM saved;
SELECT lives_ok('SELECT public.update_my_profile_v1(owner_id,''{"activities":[]}''::jsonb) FROM people','previously onboarded account can clear preferences');
SELECT is(public.get_my_onboarding_state_v1()#>>'{profile,onboarding_completed_at}',snapshot#>>'{profile,onboarding_completed_at}','completion survives edits') FROM saved;
SELECT set_config('request.jwt.claim.sub',(SELECT stranger::text FROM people),true);
SELECT ok(public.get_my_onboarding_state_v1()#>>'{profile,onboarding_completed_at}' IS NULL,'another account cannot inherit the marker');
SELECT is((SELECT count(*)::int FROM outing_access_private.onboarding_completions),0,'private marker from another account is invisible');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
