BEGIN;
SET LOCAL search_path=public,extensions,pg_temp;
SELECT plan(9);
SELECT ok(NOT EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE p.proowner='postgres'::regrole AND n.nspname IN ('public','outing_discovery_private','outing_access_private','outing_places_private')
    AND p.prosrc ~* '\mpublic\.(st_[[:alnum:]_]+|geometry|geography)\M'),'application bodies resolve spatial functions and types across supported schemas');
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.get_nearby_outings(float8,float8,float8)'::regprocedure),'nearby reader uses caller permissions');
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.get_nearby_outings_v1(float8,float8,float8)'::regprocedure),'compatibility reader uses caller permissions');
SELECT is((SELECT st_astext(exact_point::geometry) FROM outing_places_private.resolve_pin(
  'Gate @ 18.5, 73.8', st_setsrid(st_makepoint(73.8,18.5),4326)::geography)),
  'POINT(73.8 18.5)', 'a resolved venue keeps its exact point across spatial lookup schemas');
CREATE TEMP TABLE fixture AS SELECT gen_random_uuid() host,gen_random_uuid() member,gen_random_uuid() outsider;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT unnest(ARRAY[host,member,outsider]),'{}'::jsonb FROM fixture;
ALTER TABLE public.outings DISABLE TRIGGER guard_private_outing;
CREATE TEMP TABLE created AS WITH new_outing AS (
  INSERT INTO public.outings(title,host_id,start_time,max_attendees,location_name,is_private)
  SELECT 'Spatial QA', host, now()+interval '2 days',10,'Test at @ -62.1, 153.1',true FROM fixture RETURNING id
) SELECT id FROM new_outing;

ALTER TABLE public.outings ENABLE TRIGGER guard_private_outing;
INSERT INTO public.outing_attendees(outing_id,user_id,status)
  SELECT id, u,'going' FROM created,fixture,unnest(ARRAY[host,member]) u
  ON CONFLICT(outing_id,user_id) DO UPDATE SET status='going';
GRANT SELECT ON fixture,created TO authenticated;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',(SELECT member::text FROM fixture),true);
SELECT lives_ok($q$SELECT public.set_my_location(-62.1,153.1,'Test')$q$,'profile location persists using the spatial lookup path');
SELECT is((SELECT (public.get_my_onboarding_state_v1()#>>'{profile,latitude}')::numeric),-62.1::numeric,'caller can recover its saved coordinates');
SELECT is((SELECT attendance_count FROM public.get_nearby_outings_v1(-62.1,153.1,500) WHERE id=(SELECT id FROM created)),2,'private member sees complete aggregate count');
SELECT set_config('request.jwt.claim.sub',(SELECT outsider::text FROM fixture),true);
SELECT is((SELECT count(*) FROM public.get_nearby_outings_v1(-62.1,153.1,500) WHERE id=(SELECT id FROM created)),0::bigint,'uninvited caller cannot see the private outing');
RESET ROLE;
UPDATE public.outings SET is_private=false WHERE id=(SELECT id FROM created);
INSERT INTO public.blocks(blocker_id,blocked_id) SELECT host,outsider FROM fixture;
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*) FROM public.get_nearby_outings_v1(-62.1,153.1,500) WHERE id=(SELECT id FROM created)),0::bigint,'host block also hides public outings through the compatibility reader');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
