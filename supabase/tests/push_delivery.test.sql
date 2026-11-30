BEGIN;
SET LOCAL search_path = public, extensions, pg_temp;
SELECT plan(10);
SELECT ok(NOT has_function_privilege('authenticated','outing_chat_private.dispatch_pending_push()','EXECUTE'),
  'application accounts cannot invoke the private scheduler');
SELECT is((SELECT count(*)::int FROM cron.job WHERE jobname='outing-push-delivery' AND active
  AND schedule='* * * * *' AND command='SELECT outing_chat_private.dispatch_pending_push()'),1,
  'one active job services the push queue each minute');
SELECT ok(NOT has_function_privilege('authenticated','public.claim_push_deliveries_v1(text[],bigint)','EXECUTE'), 'only the sender can claim work');
SELECT ok(NOT has_function_privilege('anon','public.finish_push_delivery_v1(bigint,bigint,integer)','EXECUTE'), 'visitors cannot acknowledge deliveries');
CREATE TEMP TABLE fixture AS SELECT gen_random_uuid() AS owner_id, gen_random_uuid() AS session_id;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT owner_id,'{}'::jsonb FROM fixture;
INSERT INTO auth.sessions(id,user_id,created_at,updated_at) SELECT session_id,owner_id,now(),now() FROM fixture;
INSERT INTO public.user_devices(user_id,device_id,platform,push_environment,push_token,auth_session_id)
SELECT owner_id,session_id::text,'android','fcm','test-push-'||session_id,session_id FROM fixture;
CREATE TEMP TABLE test_notice AS WITH inserted AS (
 INSERT INTO public.user_notifications(recipient_user_id,type,message) SELECT owner_id,'system','Test' FROM fixture RETURNING id
) SELECT id FROM inserted;
SELECT is((SELECT count(*)::int FROM outing_chat_private.push_deliveries WHERE notification_id=(SELECT id FROM test_notice)),1,'enrolled recipient queued once');
SELECT is((SELECT count(*)::int FROM public.claim_push_deliveries_v1(ARRAY['apns'], (SELECT id FROM test_notice)) WHERE notification_id=(SELECT id FROM test_notice)),0,'unconfigured providers retain pending work');
CREATE TEMP TABLE claim AS SELECT * FROM public.claim_push_deliveries_v1(ARRAY['fcm'], (SELECT id FROM test_notice)) WHERE notification_id=(SELECT id FROM test_notice);
SELECT is((SELECT count(*)::int FROM claim),1,'sender claims the authorized installation');
SELECT is((SELECT count(*)::int FROM public.claim_push_deliveries_v1(ARRAY['fcm'], (SELECT id FROM test_notice)) WHERE notification_id=(SELECT id FROM test_notice)),0,'concurrent repeat does not claim leased work');
SELECT public.finish_push_delivery_v1(notification_id,device_id,attempt+1) FROM claim;
SELECT is((SELECT count(*)::int FROM outing_chat_private.push_deliveries WHERE notification_id=(SELECT id FROM test_notice)),1,'a stale acknowledgement leaves work available');
SELECT public.finish_push_delivery_v1(notification_id,device_id,attempt) FROM claim;
SELECT is((SELECT count(*)::int FROM outing_chat_private.push_deliveries WHERE notification_id=(SELECT id FROM test_notice)),0,'matching acknowledgement retires work');
SELECT * FROM finish();
ROLLBACK;
