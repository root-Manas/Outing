BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions,pg_temp;
SELECT plan(9);

SELECT is(outing_access_private.feed_score(true,4999,0,0,now()),85::float8,'matched interest and nearest distance');
SELECT is(outing_access_private.feed_score(false,5000,0,0,now()-interval '2 hours'),25::float8,'5 km and 2 hours use the next band');
SELECT is(outing_access_private.feed_score(false,20000,0,0,now()-interval '24 hours'),10::float8,'20 km and 24 hours use the next band');
SELECT is(outing_access_private.feed_score(false,50000,20,1,now()-interval '48 hours'),15::float8,'engagement caps at 15');
SELECT is(outing_access_private.feed_score(false,NULL,2,3,now()),38::float8,'missing distance and comment weighting');

CREATE TEMP TABLE feed_people AS SELECT gen_random_uuid() AS viewer, gen_random_uuid() AS author;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT unnest(ARRAY[viewer,author]),'{}'::jsonb FROM feed_people;
CREATE TEMP TABLE feed_post AS WITH inserted AS (
  INSERT INTO public.posts(user_id,text,created_at) SELECT author,'ranking fixture',now()+interval '1 minute' FROM feed_people
  RETURNING id
) SELECT id FROM inserted;
GRANT SELECT ON feed_people,feed_post TO authenticated;
SELECT set_config('request.jwt.claim.sub',(SELECT viewer::text FROM feed_people),true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*) FROM public.get_feed_v1((SELECT viewer FROM feed_people),NULL,NULL,50000,100) f JOIN feed_post USING(id)),1::bigint,'public author is visible');
SELECT throws_ok('SELECT * FROM public.get_feed_v1((SELECT author FROM feed_people),NULL,NULL)','P0001','user_mismatch','another viewer cannot be impersonated');
RESET ROLE;
INSERT INTO public.user_settings(user_id,profile_private) SELECT author,true FROM feed_people
 ON CONFLICT(user_id) DO UPDATE SET profile_private=true;
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*) FROM public.get_feed_v1((SELECT viewer FROM feed_people),NULL,NULL,50000,100) f JOIN feed_post USING(id)),0::bigint,'private author excluded');
RESET ROLE;
UPDATE public.user_settings SET profile_private=false WHERE user_id=(SELECT author FROM feed_people);
INSERT INTO public.blocks(blocker_id,blocked_id) SELECT viewer,author FROM feed_people;
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*) FROM public.get_feed_v1((SELECT viewer FROM feed_people),NULL,NULL,50000,100) f JOIN feed_post USING(id)),0::bigint,'blocked author excluded');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
