BEGIN;
SET LOCAL search_path=public,extensions,pg_temp;
SELECT no_plan();
CREATE TEMP TABLE graph_people AS SELECT n,gen_random_uuid() uid FROM generate_series(1,72) n;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT uid,'{}'::jsonb FROM graph_people;
UPDATE public.profiles p SET first_name='Graph '||n,city=CASE WHEN n IN (1,2,5) THEN 'Pune' END
  FROM graph_people u WHERE p.id=u.uid;
INSERT INTO public.activities(id,label) SELECT 'graph-'||s,'Graph '||s FROM generate_series(1,8) s;
INSERT INTO public.user_activities(user_id,activity_id)
  SELECT uid,'graph-'||s FROM graph_people CROSS JOIN generate_series(1,8) s
  WHERE n IN (1,2) OR (n IN (3,8,9,10,11) AND s=1);
INSERT INTO public.follows(follower_id,following_id,status)
  SELECT a.uid,b.uid,f.status FROM (VALUES (1,2,'accepted'),(2,1,'accepted'),(1,3,'accepted'),
    (3,1,'pending'),(1,8,'accepted'),(8,1,'accepted'),(1,9,'accepted'),(1,10,'accepted'),(6,5,'accepted')) f(src,dst,status)
    JOIN graph_people a ON a.n=f.src JOIN graph_people b ON b.n=f.dst;
INSERT INTO public.blocks(blocker_id,blocked_id) SELECT a.uid,b.uid FROM (VALUES(1,9),(10,1),(12,1)) t(src,dst)
  JOIN graph_people a ON a.n=t.src JOIN graph_people b ON b.n=t.dst;
INSERT INTO public.user_settings(user_id,profile_private) SELECT uid,true FROM graph_people WHERE n=8
  ON CONFLICT(user_id) DO UPDATE SET profile_private=true;
CREATE TEMP TABLE graph_events AS WITH created AS (
  INSERT INTO public.outings(title,host_id,start_time,max_attendees,status,join_mode)
  SELECT v.title,p.uid,now()+interval '4 days',100,v.state::public.outing_status,v.mode
  FROM (VALUES ('recent',-3,'completed','instant',1),('old',-200,'completed','instant',1),
    ('future',4,'upcoming','instant',1),('cancelled',-2,'cancelled','instant',1),
    ('review',4,'upcoming','host_review',1),('blockedhost',-20,'completed','instant',12)) v(title,days,state,mode,host)
    JOIN graph_people p ON p.n=v.host RETURNING id,title
) SELECT * FROM created;
UPDATE public.outings o SET start_time=now()+(CASE e.title WHEN 'recent' THEN -3 WHEN 'old' THEN -200 WHEN 'cancelled' THEN -2 ELSE -20 END)*interval '1 day'
  FROM graph_events e WHERE e.id=o.id AND e.title IN ('recent','old','cancelled','blockedhost');
INSERT INTO public.outing_attendees(outing_id,user_id,status)
 SELECT e.id,p.uid,t.st::public.attendance_status FROM (VALUES
 ('recent',1,'going'),('recent',2,'attended'),('recent',7,'missed'),('old',1,'attended'),('old',2,'going'),('old',4,'going'),
 ('future',1,'going'),('future',5,'going'),('cancelled',1,'going'),('cancelled',5,'going'),
 ('blockedhost',1,'going'),('blockedhost',5,'going'),('review',1,'going'),('review',2,'going'),('review',3,'going'),
 ('review',8,'going'),('review',9,'going'),('review',10,'going'),('review',11,'pending'),('review',4,'cancelled')
 ) t(title,n,st) JOIN graph_events e ON e.title=t.title JOIN graph_people p ON p.n=t.n
 ON CONFLICT(outing_id,user_id) DO UPDATE SET status=excluded.status;
GRANT SELECT ON graph_people,graph_events TO authenticated;
SELECT ok(NOT has_schema_privilege('authenticated','outing_graph','usage'),'rank schema is private');
SELECT ok(NOT has_function_privilege('authenticated','outing_graph.people_rank(uuid,bigint,uuid[])','execute'),'rank function is private');
SELECT ok(NOT has_function_privilege('anon','public.get_outing_social_proof_v1(bigint[])','execute'),'anonymous proof is denied');
SELECT ok(NOT has_function_privilege('anon','public.suggest_people_v1(bigint,uuid[],integer)','execute'),'anonymous suggestions are denied');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','',true);
SELECT throws_ok($$SELECT * FROM public.suggest_people_v1()$$,'42501',NULL,'empty auth subject cannot get suggestions');
SELECT throws_ok($$SELECT * FROM public.get_outing_social_proof_v1('{}')$$,'42501',NULL,'empty auth subject cannot get proof');
SELECT set_config('request.jwt.claim.sub',(SELECT uid::text FROM graph_people WHERE n=1),true);
SELECT is((SELECT user_id FROM public.suggest_people_v1() LIMIT 1),(SELECT uid FROM graph_people WHERE n=2),'strongest candidate first');
SELECT is((SELECT score FROM public.suggest_people_v1() WHERE user_id=(SELECT uid FROM graph_people WHERE n=2)),17::numeric,'two outings, capped interests, mutual, recent and city score');
SELECT is((SELECT shared_activities FROM public.suggest_people_v1() WHERE user_id=(SELECT uid FROM graph_people WHERE n=2)),8,'raw activity count retained');
SELECT is((SELECT score FROM public.suggest_people_v1() WHERE user_id=(SELECT uid FROM graph_people WHERE n=4)),3::numeric,'older coattendance does not get recency bonus');
SELECT is((SELECT mutual_follows FROM public.suggest_people_v1() WHERE user_id=(SELECT uid FROM graph_people WHERE n=3)),0,'pending return edge is not reciprocal');
SELECT is((SELECT count(*)::int FROM public.suggest_people_v1() s JOIN graph_people p ON p.uid=s.user_id WHERE n IN (1,5,7,8,9,10)),0,'future, missed, cancelled, hidden-host, private and blocked evidence excluded');
SELECT is((SELECT count(*)::int FROM public.suggest_people_v1(NULL,ARRAY[(SELECT uid FROM graph_people WHERE n=2),NULL::uuid]) WHERE user_id=(SELECT uid FROM graph_people WHERE n=2)),0,'explicit exclusions work with null array entries');
SELECT is((SELECT count(*)::int FROM public.suggest_people_v1((SELECT id FROM graph_events WHERE title='review'))),0,'existing seats including pending and cancelled excluded from host suggestions');
SELECT is((SELECT followed_going FROM public.get_outing_social_proof_v1(ARRAY[(SELECT id FROM graph_events WHERE title='review')])),2,'only visible followed joined members count');
SELECT is((SELECT mutual_going FROM public.get_outing_social_proof_v1(ARRAY[(SELECT id FROM graph_events WHERE title='review')])),1,'reciprocal going excludes the pending reverse edge');
SELECT is((SELECT array_agg(id) FROM public.get_outing_social_proof_v1(ARRAY[(SELECT id FROM graph_events WHERE title='review'),(SELECT id FROM graph_events WHERE title='old'),(SELECT id FROM graph_events WHERE title='review')])),
  ARRAY[(SELECT id FROM graph_events WHERE title='review'),(SELECT id FROM graph_events WHERE title='old')],'proof deduplicates and preserves first input order');
SELECT is((SELECT count(*)::int FROM public.get_outing_social_proof_v1(array_fill(-1::bigint,ARRAY[200])||ARRAY[(SELECT id FROM graph_events WHERE title='review')])),0,'only first 200 input IDs inspected');
SELECT set_config('request.jwt.claim.sub',(SELECT uid::text FROM graph_people WHERE n=11),true);
SELECT throws_ok($$SELECT * FROM public.suggest_people_v1((SELECT id FROM graph_events WHERE title='review'))$$,'42501',NULL,'pending member cannot run host suggestions');
SELECT is((SELECT count(*)::int FROM public.get_outing_social_proof_v1(ARRAY[(SELECT id FROM graph_events WHERE title='review')])),0,'pending member sees no proof row');
SELECT set_config('request.jwt.claim.sub',(SELECT uid::text FROM graph_people WHERE n=6),true);
SELECT is((SELECT count(*)::int FROM public.suggest_people_v1()),0,'cold start returns no invented graph evidence');
SELECT is((SELECT followed_going FROM public.get_outing_social_proof_v1(ARRAY[(SELECT id FROM graph_events WHERE title='future')])),1,'nonmember sees followed going count on public instant card');
SELECT is((SELECT count(*)::int FROM public.get_outing_roster_v1((SELECT id FROM graph_events WHERE title='future'))),0,'aggregate access does not expose names');
SELECT is((SELECT count(*)::int FROM public.get_outing_social_proof_v1(ARRAY[(SELECT id FROM graph_events WHERE title='review')])),0,'nonmember sees no approval-mode proof');
RESET ROLE;
INSERT INTO public.user_activities(user_id,activity_id) SELECT uid,'graph-1' FROM graph_people WHERE n>=13;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',(SELECT uid::text FROM graph_people WHERE n=1),true);
SELECT is((SELECT count(*)::int FROM public.suggest_people_v1(NULL,'{}',999)),50,'people results capped at 50');
SELECT is((SELECT count(*)::int FROM public.suggest_people_v1(NULL,'{}',0)),0,'zero limit returns no rows');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;

