BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions,pg_temp;
SELECT plan(11);
SELECT ok(NOT has_function_privilege('authenticated','public.rls_auto_enable()','execute'),'DDL trigger is internal');
SELECT ok(to_regprocedure('public.can_upload_story_v1(text)') IS NULL,'story policy helper is outside the exposed schema');
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.get_feed_v1(uuid,float8,float8,float8,int,int)'::regprocedure),'feed alias uses caller privileges');
CREATE TEMP TABLE fixture AS SELECT gen_random_uuid() AS author, gen_random_uuid() AS viewer;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT unnest(ARRAY[author,viewer]),'{}'::jsonb FROM fixture;
CREATE TEMP TABLE fixture_posts AS WITH inserted AS (
  INSERT INTO public.posts(user_id,text) SELECT author,'visible post' FROM fixture RETURNING id
) SELECT id FROM inserted;
CREATE TEMP TABLE fixture_comment AS WITH inserted AS (
  INSERT INTO public.post_comments(post_id,user_id,text) SELECT id,author,'visible comment' FROM fixture_posts,fixture RETURNING id
) SELECT id FROM inserted;
GRANT SELECT ON fixture,fixture_posts,fixture_comment TO authenticated;
SELECT set_config('request.jwt.claim.sub',(SELECT viewer::text FROM fixture),true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*) FROM public.get_post_comments_v1((SELECT id FROM fixture_posts))),1::bigint,'public comments are visible');
SELECT lives_ok('SELECT * FROM public.create_post_comment_v1((SELECT id FROM fixture_posts),''reply'',(SELECT id FROM fixture_comment))','member can submit reply through existing RPC');
SELECT ok((SELECT jsonb_typeof(public.get_my_app_snapshot()))='object','invoker bootstrap alias works');
SELECT lives_ok('SELECT * FROM public.get_feed_v1((SELECT viewer FROM fixture),NULL,NULL)','invoker feed alias works');
RESET ROLE;
INSERT INTO public.blocks(blocker_id,blocked_id) SELECT author,viewer FROM fixture;
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*) FROM public.get_post_comments_v1((SELECT id FROM fixture_posts))),0::bigint,'blocked post comments hidden from RPC');
SELECT is((SELECT count(*) FROM public.post_comments WHERE post_id=(SELECT id FROM fixture_posts)),0::bigint,'blocked post comments hidden from direct reads');
SELECT throws_ok('SELECT * FROM public.create_post_comment_v1((SELECT id FROM fixture_posts),''blocked'')','42501',NULL,'blocked post rejects reply');
SELECT throws_ok('INSERT INTO public.post_likes(post_id,user_id) SELECT id,viewer FROM fixture_posts,fixture','42501',NULL,'blocked post rejects direct like');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
