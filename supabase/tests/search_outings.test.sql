BEGIN;
SET LOCAL search_path=public,extensions,pg_temp;
SELECT plan(10);
CREATE TEMP TABLE users_search AS SELECT gen_random_uuid() host,gen_random_uuid() guest;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT unnest(ARRAY[host,guest]),'{}'::jsonb FROM users_search;
INSERT INTO public.activities(id,label,category) VALUES ('search-test','Trail Search','Test sports');
ALTER TABLE public.outings DISABLE TRIGGER guard_private_outing;
CREATE TEMP TABLE search_fixture AS WITH rows AS (
  INSERT INTO public.outings(title,host_id,start_time,max_attendees,location_name,is_private,activity_id)
  SELECT 'Club outing '||i,host,now()+interval '2 days',6,'Test park',i=29,'search-test'
  FROM users_search CROSS JOIN generate_series(1,29) i RETURNING id,title
) SELECT * FROM rows;
ALTER TABLE public.outings ENABLE TRIGGER guard_private_outing;
GRANT SELECT ON users_search,search_fixture TO authenticated;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',(SELECT guest::text FROM users_search),true);
CREATE TEMP TABLE search_page AS SELECT public.search_outings_v1('','search-test') cards;
SELECT is(jsonb_array_length(cards),25,'exact activity finds a full page plus one') FROM search_page;
SELECT is(jsonb_array_length(public.search_outings_v1('park sports','search-test')),25,'search words can match venue and activity category');
SELECT is(jsonb_array_length(public.search_outings_v1('','search-test',(cards->23->>'start_time')::timestamptz,(cards->23->>'id')::bigint)),4,'cursor reaches later outings at the same start time') FROM search_page;
SELECT is(public.search_outings_v1('Club outing 29','search-test'),'[]'::jsonb,'a private outing is excluded');
SELECT is(public.search_outings_v1('','unrelated-activity'),'[]'::jsonb,'activity selection requires exact activity ID');
SELECT is(public.search_outings_v1('%_','search-test'),'[]'::jsonb,'SQL wildcards are literal');
SELECT is(public.search_outings_v1('',NULL),'[]'::jsonb,'no unfiltered directory scan');
RESET ROLE;
INSERT INTO public.outing_attendees(outing_id,user_id,status)
  SELECT id,guest,'invited' FROM search_fixture,users_search WHERE title='Club outing 29';
SET LOCAL ROLE authenticated;
SELECT ok(public.search_outings_v1('Club outing 29','search-test') @> '[{"viewer_status":"invited"}]','invited guest can find their private outing');
RESET ROLE;
INSERT INTO public.blocks(blocker_id,blocked_id) SELECT host,guest FROM users_search;
SET LOCAL ROLE authenticated;
SELECT is(public.search_outings_v1('','search-test'),'[]'::jsonb,'host block hides outings including invitations');
SELECT ok(NOT has_function_privilege('anon','public.search_outings_v1(text,text,timestamptz,bigint)','execute'),'signed-out users cannot call discovery search');
SELECT * FROM finish();
ROLLBACK;
