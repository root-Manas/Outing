BEGIN;
SET LOCAL search_path=public,extensions,pg_temp;
SET LOCAL TIME ZONE 'UTC';
SELECT plan(13);
CREATE TEMP TABLE people AS SELECT gen_random_uuid() host, gen_random_uuid() guest, gen_random_uuid() outsider;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT unnest(ARRAY[host,guest,outsider]),'{}'::jsonb FROM people;
-- Use an isolated ocean cell. All fixture changes roll back with the suite.
DELETE FROM outing_discovery_private.area_pages WHERE cell='POINT(123.4 -54.3)';
UPDATE public.profiles SET location=st_setsrid(st_makepoint(123.401,-54.301),4326)::geography
  WHERE id IN (SELECT guest FROM people UNION SELECT outsider FROM people);
-- Seed legacy private rows that predate the premium creation gate.
ALTER TABLE public.outings DISABLE TRIGGER guard_private_outing;
CREATE TEMP TABLE fixture AS WITH created AS (
  INSERT INTO public.outings(title,host_id,start_time,max_attendees,location_name,is_private)
  SELECT 'Area QA '||i,host,(current_date+1)::timestamptz,5,
    CASE WHEN i=28 THEN 'Far @ 28, 80' WHEN i=27 THEN 'Street address only' ELSE 'Nearby @ -54.301, 123.401' END,i=29
  FROM people CROSS JOIN generate_series(1,29) i RETURNING id,title
) SELECT * FROM created;

ALTER TABLE public.outings ENABLE TRIGGER guard_private_outing;
GRANT SELECT ON people,fixture TO authenticated;
SELECT ok(NOT has_function_privilege('anon','public.get_area_outings_v1(timestamptz,bigint)','execute'),'signed-out callers cannot browse');
SELECT ok(NOT has_table_privilege('authenticated','outing_discovery_private.area_pages','select'),'candidate cache is inaccessible to clients');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',(SELECT guest::text FROM people),true);
SELECT public.get_area_outings_v1() IS NOT NULL AS warm_area;
CREATE TEMP TABLE page AS SELECT public.get_area_outings_v1((current_date+1)::timestamptz,(SELECT min(id)-1 FROM fixture)) AS cards;
SELECT is(jsonb_array_length(cards),25,'24 cards and a lookahead') FROM page;
SELECT ok((cards->0->>'venue_latitude')::float BETWEEN -54.31 AND -54.30,'venue point available for device ranking') FROM page;
CREATE TEMP TABLE tail AS SELECT public.get_area_outings_v1((cards->23->>'start_time')::timestamptz,(cards->23->>'id')::bigint) cards FROM page;
SELECT is((SELECT count(*)::int FROM tail,jsonb_array_elements(cards) c JOIN fixture ON id=(c->>'id')::bigint),3,'date and ID cursor continues across same-time outings');
SELECT ok(NOT EXISTS(SELECT FROM page,tail,jsonb_array_elements(page.cards - 24) a,jsonb_array_elements(tail.cards) b WHERE a->'id'=b->'id'),'no duplicate on later pages');
SELECT ok((SELECT cards FROM tail) @> '[{"title":"Area QA 27"}]'::jsonb,'unpinned address remains discoverable');
SELECT ok(NOT ((SELECT cards FROM tail) @> '[{"title":"Area QA 28"}]'::jsonb),'distant pinned outing excluded');
SELECT ok(NOT ((SELECT cards FROM tail) @> '[{"title":"Area QA 29"}]'::jsonb),'private outing excluded');
RESET ROLE;
-- Seed legacy private rows that predate the premium creation gate.
ALTER TABLE public.outings DISABLE TRIGGER guard_private_outing;
UPDATE public.outings SET is_private=true WHERE id=(SELECT id FROM fixture WHERE title='Area QA 1');
ALTER TABLE public.outings ENABLE TRIGGER guard_private_outing;

SET LOCAL ROLE authenticated;
SELECT ok(NOT public.get_area_outings_v1() @> '[{"title":"Area QA 1"}]'::jsonb,'privacy edits take effect on an existing cache hit');
RESET ROLE;
INSERT INTO public.blocks(blocker_id,blocked_id) SELECT host,guest FROM people;
SET LOCAL ROLE authenticated;
SELECT ok(NOT EXISTS(SELECT FROM jsonb_array_elements(public.get_area_outings_v1()) c JOIN fixture ON id=(c->>'id')::bigint),'block by a host applies even on a warm shared page');
SELECT set_config('request.jwt.claim.sub',(SELECT outsider::text FROM people),true);
SELECT is(jsonb_array_length(public.get_area_outings_v1()),25,'another viewer receives their own authorized results');
RESET ROLE;
SELECT is((SELECT count(*) FROM outing_discovery_private.area_pages WHERE cell='POINT(123.4 -54.3)'),1::bigint,'same area reuses one candidate cache between viewers');
SELECT * FROM finish();
ROLLBACK;
