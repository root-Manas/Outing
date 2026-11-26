BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions, pg_temp;
SELECT plan(8);
CREATE TEMP TABLE signup_fixture AS SELECT gen_random_uuid() AS owner_id, gen_random_uuid() AS peer_id,
    'u_' || substr(md5(random()::text),1,12) AS handle,
    '+999' || lpad(floor(random()*10000000000)::bigint::text,10,'0') AS phone;
GRANT SELECT ON signup_fixture TO authenticated;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT owner_id,jsonb_build_object('contact_phone',phone) FROM signup_fixture;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT peer_id,'{}'::jsonb FROM signup_fixture;
SET LOCAL ROLE authenticated;
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',owner_id::text,true) FROM signup_fixture; END $$;
SELECT is((SELECT p.phone FROM public.profiles p JOIN signup_fixture f ON f.owner_id=p.id),
  (SELECT phone FROM signup_fixture), 'signup stores the international contact before further steps');
SELECT is((SELECT s.phone FROM public.user_settings s JOIN signup_fixture f ON f.owner_id=s.user_id),
  (SELECT phone FROM signup_fixture), 'private settings match the signup contact');
DO $$ BEGIN PERFORM public.update_my_profile_v1(owner_id,jsonb_build_object('username',handle,'age',23,'gender','female')) FROM signup_fixture; END $$;
SELECT ok((SELECT age=23 AND gender='female' FROM public.profiles p JOIN signup_fixture f ON p.id=f.owner_id),
  'identity fields persist before location or interests');
DO $$ BEGIN PERFORM public.update_my_profile_v1(owner_id,'{"city":"Pune","latitude":18.52,"longitude":73.85}') FROM signup_fixture; END $$;
SELECT ok((SELECT city='Pune' AND abs(st_x(location::geometry)-73.85)<0.00001 AND abs(st_y(location::geometry)-18.52)<0.00001 FROM public.profiles p JOIN signup_fixture f ON p.id=f.owner_id),'city and ordered GPS coordinates persist');
SELECT ok((SELECT public.is_username_available_v1(upper(handle)) FROM signup_fixture),'the owner can keep their handle');
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',peer_id::text,true) FROM signup_fixture; END $$;
SELECT ok((SELECT NOT public.is_username_available_v1(upper(handle)) FROM signup_fixture),'a hidden owner still reserves their case-insensitive handle');
SELECT ok((SELECT public.is_username_available_v1('z_'||substr(handle,3)) FROM signup_fixture),'a fresh handle is available');
SELECT ok(NOT has_function_privilege('anon','public.is_username_available_v1(text)','EXECUTE'),'anonymous users cannot look up handle availability');
SELECT * FROM finish();
ROLLBACK;
