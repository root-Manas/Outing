BEGIN;
SET LOCAL search_path=public,extensions,pg_temp;
SELECT no_plan();
CREATE TEMP TABLE people AS SELECT gen_random_uuid() viewer,gen_random_uuid() host,gen_random_uuid() other;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT unnest(ARRAY[viewer,host,other]),'{}'::jsonb FROM people;
INSERT INTO public.activities(id,label,category) VALUES ('view-interest','Walk','Other');
ALTER TABLE public.outings DISABLE TRIGGER guard_private_outing;
CREATE TEMP TABLE events AS WITH created AS (
  INSERT INTO public.outings(title,activity_id,host_id,is_private,start_time,max_attendees)
    SELECT 'view-'||i,'view-interest',CASE WHEN i=3 THEN viewer ELSE host END,i=4,now()+interval '2 days',4
    FROM people,generate_series(1,4) i RETURNING id,title
) SELECT * FROM created;
ALTER TABLE public.outings ENABLE TRIGGER guard_private_outing;
SELECT ok(NOT has_function_privilege('anon','public.record_outing_interest_v1(uuid,bigint)','EXECUTE'),'signed-out callers cannot write detail interest');
SELECT set_config('request.jwt.claim.sub',(SELECT viewer::text FROM people),true);
SELECT public.record_outing_interest_v1(viewer,id) FROM people,events WHERE title='view-1';
SELECT is((SELECT count(*) FROM outing_access_private.activity_affinity WHERE owner_id=(SELECT viewer FROM people)),0::bigint,'no view signal before consent');
SELECT public.set_my_recommendations_v1(viewer,true) FROM people;
SELECT throws_ok('SELECT public.record_outing_interest_v1(other,id) FROM people,events LIMIT 1','42501',NULL,'cannot add another account signal');
SELECT public.record_outing_interest_v1(viewer,id) FROM people,events WHERE title IN ('view-3','view-4');
INSERT INTO public.blocks(blocker_id,blocked_id) SELECT viewer,host FROM people;
SELECT public.record_outing_interest_v1(viewer,id) FROM people,events WHERE title='view-1';
SELECT is(public.get_my_recommendations_v1()->'weights','{}'::jsonb,'own, inaccessible private, and blocked outings earn no points');
DELETE FROM public.blocks WHERE blocker_id=(SELECT viewer FROM people);
SELECT public.record_outing_interest_v1(viewer,id) FROM people,events WHERE title IN ('view-1','view-2');
SELECT is((public.get_my_recommendations_v1()#>>'{weights,view-interest}')::float8,0.5::float8/16,'two outings with one activity yield one daily signal');
DELETE FROM outing_access_private.activity_affinity WHERE owner_id=(SELECT viewer FROM people);
SELECT public.record_outing_interest_v1(viewer,id) FROM people,events WHERE title='view-1';
SELECT is(public.get_my_recommendations_v1()->'weights','{}'::jsonb,'evicting weights does not reset daily deduplication');
UPDATE outing_access_private.recommendation_members SET view_day=view_day-1 WHERE owner_id=(SELECT viewer FROM people);
SELECT public.record_outing_interest_v1(viewer,id) FROM people,events WHERE title='view-2';
SELECT is((public.get_my_recommendations_v1()#>>'{weights,view-interest}')::float8,0.5::float8/16,'next UTC day can contribute again');
UPDATE outing_access_private.recommendation_members SET viewed_activities=ARRAY(SELECT i::text FROM generate_series(1,64) i)
  WHERE owner_id=(SELECT viewer FROM people);
SELECT public.record_outing_interest_v1(viewer,id) FROM people,events WHERE title='view-2';
SELECT is((public.get_my_recommendations_v1()#>>'{weights,view-interest}')::float8,0.5::float8/16,'64-activity daily cap is enforced');
SELECT public.set_my_recommendations_v1(viewer,false) FROM people;
SELECT is((SELECT count(*) FROM outing_access_private.recommendation_members WHERE owner_id=(SELECT viewer FROM people)),0::bigint,'disabling removes the deduplication set');
SELECT * FROM finish();
ROLLBACK;
