BEGIN;
SET LOCAL search_path=public,extensions,pg_temp;
SELECT plan(12);
CREATE TEMP TABLE fixture AS SELECT gen_random_uuid() host,gen_random_uuid() guest,gen_random_uuid() outsider,
  (current_date+7)::timestamp AT TIME ZONE 'Asia/Kolkata' AS first;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT unnest(ARRAY[host,guest,outsider]),'{}'::jsonb FROM fixture;
UPDATE public.profiles SET location=st_setsrid(st_makepoint(70,30),4326)::geography WHERE id=(SELECT guest FROM fixture);
INSERT INTO public.outings(title,host_id,start_time,max_attendees,location_name,is_private)
  SELECT 'Earlier outing '||i,host,first-interval '1 day',5,'Park',false FROM fixture CROSS JOIN generate_series(1,26) i;
ALTER TABLE public.outings DISABLE TRIGGER guard_private_outing;
CREATE TEMP TABLE events AS WITH inserted AS (
  INSERT INTO public.outings(title,host_id,start_time,max_attendees,location_name,is_private)
  SELECT 'day-'||i,host,CASE WHEN i=0 THEN first-interval '1 second' WHEN i=31 THEN first+interval '24 hours'
    ELSE first END,10,CASE WHEN i=29 THEN 'Distant @ -30, -80' ELSE 'Park' END,i IN (27,28)
  FROM fixture CROSS JOIN generate_series(0,31) i RETURNING id,title
) SELECT * FROM inserted;
ALTER TABLE public.outings ENABLE TRIGGER guard_private_outing;
INSERT INTO public.outing_attendees(outing_id,user_id,status)
  SELECT id,guest,'invited' FROM events,fixture WHERE title='day-27';
GRANT SELECT ON fixture,events TO authenticated;
SELECT ok(NOT has_function_privilege('anon','public.get_day_outings_v1(timestamptz,timestamptz,timestamptz,bigint)','execute'),'anonymous users cannot browse dates');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',(SELECT guest::text FROM fixture),true);
CREATE TEMP TABLE first_page AS SELECT public.get_day_outings_v1(first,first+interval '24 hours') cards FROM fixture;
SELECT ok(NOT EXISTS(SELECT FROM jsonb_array_elements(public.get_area_outings_v1()) c
  JOIN events ON id=(c->>'id')::bigint),'the generic first page contains none of the requested day fixtures');
CREATE TEMP TABLE last_page AS SELECT public.get_day_outings_v1(first,first+interval '24 hours',
  (cards->23->>'start_time')::timestamptz,(cards->23->>'id')::bigint) cards FROM fixture,first_page;
SELECT is((SELECT jsonb_array_length(cards) FROM first_page),25,'tied starts page by id with lookahead');
SELECT is((SELECT jsonb_array_length(cards) FROM last_page),4,'all later accessible cards remain reachable');
SELECT ok((SELECT cards @> '[{"title":"day-27","viewer_status":"invited"}]' FROM last_page),'private invitation is present with actual RSVP state');
SELECT ok(NOT EXISTS(SELECT FROM last_page,jsonb_array_elements(cards) c WHERE c->>'title' IN ('day-28','day-29')),'uninvited private and distant public rows excluded');
SELECT ok(NOT EXISTS(SELECT FROM first_page,last_page,jsonb_array_elements(first_page.cards||last_page.cards) c
  WHERE c->>'title' IN ('day-0','day-31')),'both adjacent local days excluded');
SELECT ok(NOT EXISTS(SELECT FROM first_page,last_page,jsonb_array_elements(first_page.cards-24) a,jsonb_array_elements(last_page.cards) b
  WHERE a->'id'=b->'id'),'pagination does not repeat cards across ties');
SELECT throws_ok('SELECT public.get_day_outings_v1(now(),now()+interval ''7 days'')','22023','Invalid day or cursor','rejects unbounded requests');
SELECT throws_ok('SELECT public.get_day_outings_v1(now(),now()+interval ''1 day'',NULL,2)','22023','Invalid day or cursor','rejects incomplete cursor');
RESET ROLE;
INSERT INTO public.blocks(blocker_id,blocked_id) SELECT guest,host FROM fixture;
SET LOCAL ROLE authenticated;
SELECT is((SELECT public.get_day_outings_v1(first,first+interval '24 hours') FROM fixture),'[]'::jsonb,'viewer block also removes personal invitations');
SELECT set_config('request.jwt.claim.sub',(SELECT host::text FROM fixture),true);
SELECT ok((SELECT public.get_day_outings_v1(first,first+interval '24 hours',first,(SELECT id FROM events WHERE title='day-26')) FROM fixture)
  @> '[{"title":"day-28"}]','host retains their private outings');
SELECT * FROM finish();
ROLLBACK;
