BEGIN;
SET LOCAL search_path=public,extensions,pg_temp;
SELECT plan(16);
CREATE TEMP TABLE social_fixture AS SELECT gen_random_uuid() owner,gen_random_uuid() actor,gen_random_uuid() peer,gen_random_uuid() sid;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT id,'{}'::jsonb FROM social_fixture f CROSS JOIN LATERAL unnest(ARRAY[f.owner,f.actor,f.peer]) id;
UPDATE public.profiles SET first_name='Mira' WHERE id=(SELECT actor FROM social_fixture);
INSERT INTO auth.sessions(id,user_id,created_at,updated_at) SELECT sid,owner,now(),now() FROM social_fixture;
INSERT INTO public.user_devices(user_id,device_id,platform,push_environment,push_token,auth_session_id)
  SELECT owner,sid::text,'android','fcm',sid::text,sid FROM social_fixture;
CREATE TEMP TABLE test_post AS WITH p AS (
  INSERT INTO public.posts(user_id,text) SELECT owner,'Test' FROM social_fixture RETURNING id
) SELECT id FROM p;
INSERT INTO public.post_comments(post_id,user_id,text) SELECT id,owner,'Owner comment' FROM test_post,social_fixture;
SELECT is((SELECT count(*)::int FROM public.user_notifications WHERE post_id=(SELECT id FROM test_post)),0,'self comment is silent');
CREATE TEMP TABLE first_comment AS WITH c AS (
  INSERT INTO public.post_comments(post_id,user_id,text) SELECT id,actor,'Private message body' FROM test_post,social_fixture RETURNING id
) SELECT id FROM c;
SELECT is((SELECT message FROM public.user_notifications WHERE post_id=(SELECT id FROM test_post)),'Mira commented on your post.','inbox credits the real actor and omits comment text');
CREATE TEMP TABLE target_notification AS SELECT id FROM public.user_notifications WHERE post_id=(SELECT id FROM test_post);
SELECT is((SELECT actor_label FROM public.claim_push_deliveries_v2(ARRAY['fcm'],(SELECT id FROM target_notification))),'Mira','public interaction permits the public actor name');
INSERT INTO public.post_comments(post_id,parent_id,user_id,text)
  SELECT p.id,c.id,f.peer,'Reply' FROM test_post p,first_comment c,social_fixture f;
SELECT is((SELECT count(*)::int FROM public.user_notifications n,social_fixture f WHERE n.post_id=(SELECT id FROM test_post)
  AND n.actor_user_id=f.peer AND n.recipient_user_id IN(f.owner,f.actor)),2,'reply reaches the post and parent-comment authors');
SELECT is((SELECT metadata->>'event' FROM public.user_notifications n,social_fixture f WHERE n.post_id=(SELECT id FROM test_post)
  AND n.actor_user_id=f.peer AND n.recipient_user_id=f.actor),'comment_reply','reply identifies the conversation');
UPDATE public.user_notifications SET read_at=now() WHERE post_id=(SELECT id FROM test_post);
INSERT INTO public.user_settings(user_id,profile_private) SELECT actor,true FROM social_fixture ON CONFLICT(user_id) DO UPDATE SET profile_private=true;
INSERT INTO public.post_comments(post_id,user_id,text) SELECT id,actor,'Private actor' FROM test_post,social_fixture;
CREATE TEMP TABLE private_notice AS SELECT max(id) AS id FROM public.user_notifications WHERE post_id=(SELECT id FROM test_post);
SELECT is((SELECT message FROM public.user_notifications WHERE id=(SELECT id FROM private_notice)),'Someone commented on your post.','private profiles stay anonymous in event copy');
SELECT is((SELECT actor_label FROM public.claim_push_deliveries_v2(ARRAY['fcm'],(SELECT id FROM private_notice))),NULL::text,'private actor stays anonymous on the lock screen');
INSERT INTO public.post_comments(post_id,user_id,text) SELECT id,actor,'Before block' FROM test_post,social_fixture;
CREATE TEMP TABLE blocked_notice AS SELECT max(id) AS id FROM public.user_notifications WHERE post_id=(SELECT id FROM test_post);
INSERT INTO public.blocks(blocker_id,blocked_id) SELECT owner,actor FROM social_fixture;
SELECT is((SELECT count(*)::int FROM public.claim_push_deliveries_v2(ARRAY['fcm'],(SELECT id FROM blocked_notice))),0,'blocking after enqueue suppresses the delivery');
SELECT is((SELECT count(*)::int FROM outing_chat_private.push_deliveries WHERE notification_id=(SELECT id FROM blocked_notice)),0,'blocked deliveries retire without a provider send');
INSERT INTO public.post_comments(post_id,user_id,text) SELECT id,actor,'After block' FROM test_post,social_fixture;
SELECT is((SELECT max(id) FROM public.user_notifications WHERE post_id=(SELECT id FROM test_post)),(SELECT id FROM blocked_notice),'blocking stops subsequent inbox notifications');
SELECT ok(NOT has_function_privilege('authenticated','public.claim_push_deliveries_v2(text[],bigint)','EXECUTE'),'app accounts cannot access provider claims');
SELECT is(outing_chat_private.actor_label(NULL,'mira'),'@mira','handle fallback is a real username');
SELECT ok(has_column_privilege('authenticated','public.user_notifications','read_at','UPDATE')
  AND NOT has_column_privilege('authenticated','public.user_notifications','metadata','UPDATE')
  AND NOT has_column_privilege('authenticated','public.user_notifications','post_id','UPDATE'),
  'recipients can mark read but cannot rewrite routing or event metadata');
CREATE TEMP TABLE linked_event AS WITH o AS (
  INSERT INTO public.outings(title,host_id,start_time,max_attendees)
  SELECT 'Quiet location',owner,now()+interval '3 days',6 FROM social_fixture RETURNING id
) SELECT id FROM o;
UPDATE public.posts SET outing_id=(SELECT id FROM linked_event) WHERE id=(SELECT id FROM test_post);
UPDATE public.profiles SET first_name='River' WHERE id=(SELECT peer FROM social_fixture);
INSERT INTO public.post_comments(post_id,user_id,text) SELECT id,peer,'Event comment' FROM test_post,social_fixture;
SELECT is((SELECT actor_label FROM public.claim_push_deliveries_v2(ARRAY['fcm'],(
  SELECT max(id) FROM public.user_notifications WHERE post_id=(SELECT id FROM test_post)))),NULL::text,
  'public profiles on outing-linked posts stay anonymous on the lock screen');
INSERT INTO public.user_notifications(recipient_user_id,type,message) SELECT owner,'system','Test from support' FROM social_fixture;
SELECT is((SELECT count(*)::int FROM public.user_notifications WHERE recipient_user_id=(SELECT owner FROM social_fixture)
  AND type='system' AND message='Test from support'),1,'system producer copy is retained');
INSERT INTO public.user_notifications(recipient_user_id,actor_user_id,type,outing_id,message)
  SELECT owner,peer,'outing_approved',id,'Host approved Quiet location' FROM social_fixture,linked_event;
SELECT is((SELECT message FROM public.user_notifications WHERE type='outing_approved' AND outing_id=(SELECT id FROM linked_event)),
  'Your host approved your request to join.','approval omits private event titles');
SELECT * FROM finish();
ROLLBACK;
