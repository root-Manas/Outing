BEGIN;
SET LOCAL search_path=public,extensions,pg_temp;
SELECT no_plan();
CREATE TEMP TABLE people AS SELECT gen_random_uuid() viewer,gen_random_uuid() author,gen_random_uuid() stranger;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT unnest(ARRAY[viewer,author,stranger]),'{}'::jsonb FROM people;
INSERT INTO public.activities(id,label,category) VALUES ('rank-hikes','Hiking','Sports'),('rank-run','Running','Sports');
CREATE TEMP TABLE target AS WITH p AS (
  INSERT INTO public.posts(user_id,activity_id,text,created_at)
    SELECT author,'rank-hikes','An older hike',now()-interval '2 days' FROM people RETURNING id
) SELECT id FROM p;
SELECT set_config('request.jwt.claim.sub',(SELECT viewer::text FROM people),true);
INSERT INTO public.post_likes SELECT id,viewer FROM target,people;
SELECT is(public.get_my_recommendations_v1(),'{"enabled":false,"weights":{}}'::jsonb,'no behavioral learning before opt-in');
DELETE FROM public.post_likes WHERE post_id=(SELECT id FROM target);
SELECT public.set_my_recommendations_v1((SELECT viewer FROM people),true);
SELECT throws_ok('SELECT public.set_my_recommendations_v1((SELECT stranger FROM people),true)','42501',NULL,'cannot enable for another account');
INSERT INTO public.post_likes SELECT id,viewer FROM target,people;
SELECT is((public.get_my_recommendations_v1()#>>'{weights,rank-hikes}')::float8,0.125::float8,'confirmed like increases affinity');
INSERT INTO public.post_likes SELECT id,viewer FROM target,people ON CONFLICT DO NOTHING;
DELETE FROM public.post_likes WHERE post_id=(SELECT id FROM target);
SELECT is((public.get_my_recommendations_v1()#>>'{weights,rank-hikes}')::float8,0::float8,'unlike reverses like without duplicated replay');
INSERT INTO public.post_comments(user_id,post_id,text) SELECT viewer,id,'Good trail' FROM target,people;
SELECT public.sync_saved_posts_v1((SELECT viewer FROM people),ARRAY[(SELECT id FROM target)],'{}');
SELECT public.record_recommendation_share_v1(viewer,'post',id,'android','sheet_opened') FROM target,people;
SELECT public.record_recommendation_share_v1(viewer,'post',id,'android','sheet_opened') FROM target,people;
SELECT is((public.get_my_recommendations_v1()#>>'{weights,rank-hikes}')::float8,0.5::float8,'comment + save + one Android sheet per activity/day');
SELECT throws_ok($q$SELECT public.record_recommendation_share_v1(viewer,'post',id,'android','completed') FROM target,people$q$,
  '22023',NULL,'unsupported Android completion cannot inflate share weight');
SELECT set_config('request.jwt.claim.sub',(SELECT stranger::text FROM people),true);
SELECT is(public.get_my_recommendations_v1(),'{"enabled":false,"weights":{}}'::jsonb,'second account cannot retrieve viewer weights');
SELECT set_config('request.jwt.claim.sub',(SELECT viewer::text FROM people),true);
SELECT ok(NOT has_table_privilege('authenticated','outing_access_private.activity_affinity','SELECT'),'no direct access to member weights');
CREATE TEMP TABLE event AS WITH inserted AS (
  INSERT INTO public.outings(host_id,activity_id,title,start_time,max_attendees) SELECT author,'rank-run','Morning run',now()+interval '2 days',8 FROM people RETURNING id
) SELECT id FROM inserted;
SELECT public.change_outing_attendance_v1((SELECT id FROM event));
SELECT is((public.get_my_recommendations_v1()#>>'{weights,rank-run}')::float8,0.375::float8,'committed attendance teaches a strong preference');
SELECT public.change_outing_attendance_v1((SELECT id FROM event));
SELECT public.leave_outing_v1((SELECT id FROM event));
SELECT is((public.get_my_recommendations_v1()#>>'{weights,rank-run}')::float8,0::float8,'retry and leave restore the previous preference');

-- Create enough newer unrelated candidates to push the preferred post off a recent-only list.
INSERT INTO public.posts(user_id,activity_id,text,created_at)
  SELECT author,'rank-run','Recent run',now()-n*interval '1 second' FROM people,generate_series(1,190) n;
SELECT ok(EXISTS(SELECT FROM public.get_feed_v1((SELECT viewer FROM people),NULL,NULL,20000,20,0) f JOIN target USING(id)),
  'affinity retrieves an older preferred activity outside the recent candidate pool');
SELECT is((SELECT count(*) FROM public.get_feed_v1((SELECT viewer FROM people),NULL,NULL,20000,20,167)),20::bigint,
  'chronological tail keeps earlier posts pageable beyond the ranked pool');
SELECT ok(NOT EXISTS(SELECT id FROM public.get_feed_v1((SELECT viewer FROM people),NULL,NULL,20000,20,150)
  INTERSECT SELECT id FROM public.get_feed_v1((SELECT viewer FROM people),NULL,NULL,20000,20,170)),'adjacent pages cannot repeat posts');
INSERT INTO public.blocks(blocker_id,blocked_id) SELECT author,viewer FROM people;
SELECT is((SELECT count(*) FROM public.get_feed_v1((SELECT viewer FROM people),NULL,NULL,20000,100,0) WHERE user_id=(SELECT author FROM people)),
  0::bigint,'a bilateral block applies before retrieval/ranking');
UPDATE outing_access_private.activity_affinity SET updated_at=now()-interval '14 days' WHERE owner_id=(SELECT viewer FROM people);
SELECT is((public.get_my_recommendations_v1()#>>'{weights,rank-hikes}')::float8,0.25::float8,'learned preference halves after fourteen days');
UPDATE outing_access_private.activity_affinity SET updated_at=now()-interval '91 days' WHERE owner_id=(SELECT viewer FROM people);
SELECT is(public.get_my_recommendations_v1()->'weights','{}'::jsonb,'expired activity is immediately ignored');
INSERT INTO public.activities(id,label,category) SELECT 'rank-cap-'||n,'Activity '||n,'Test' FROM generate_series(1,66)n;
SELECT count(outing_access_private.adjust_affinity(viewer,'rank-cap-'||n,1)) FROM people,generate_series(1,66)n;
SELECT is((SELECT count(*) FROM outing_access_private.activity_affinity WHERE owner_id=(SELECT viewer FROM people)),64::bigint,'even high-cardinality interests are bounded per member');
SELECT public.set_my_recommendations_v1((SELECT viewer FROM people),false);
SELECT is((SELECT count(*) FROM outing_access_private.activity_affinity WHERE owner_id=(SELECT viewer FROM people)),0::bigint,'disabling erases all learned totals');
SELECT * FROM finish();
ROLLBACK;
