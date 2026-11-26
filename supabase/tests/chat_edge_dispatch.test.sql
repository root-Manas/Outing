BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions,pg_temp;
SELECT plan(10);
SELECT ok(NOT has_table_privilege('authenticated','outing_chat_private.live_delivery_config','SELECT'),'client cannot obtain delivery signing key');
SELECT ok(NOT has_table_privilege('anon','outing_chat_private.live_delivery_queue','SELECT'),'anonymous account cannot see notification envelopes');
SELECT ok(NOT has_function_privilege('authenticated','outing_chat_private.dispatch_live_batch()','EXECUTE'),'client cannot trigger arbitrary deliveries');
SELECT ok(NOT has_function_privilege('anon','public.my_chat_socket_url_v1()','EXECUTE'),'anonymous sessions cannot obtain socket configuration');
INSERT INTO outing_chat_private.live_delivery_config(singleton,endpoint,secret)
VALUES(true,'https://worker.example.invalid/deliver',repeat('test-key-',5))
ON CONFLICT(singleton) DO UPDATE SET endpoint=excluded.endpoint,secret=excluded.secret;
CREATE TEMP TABLE actors AS SELECT gen_random_uuid() sender,gen_random_uuid() recipient,gen_random_uuid() outsider;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT unnest(ARRAY[sender,recipient,outsider]),'{}'::jsonb FROM actors;
SELECT set_config('request.jwt.claim.sub',(SELECT sender::text FROM actors),true);
SELECT is(public.my_chat_socket_url_v1(),'wss://worker.example.invalid/socket','only the public socket URL is returned');
CREATE TEMP TABLE room AS SELECT public.get_or_create_direct_conversation_v3(recipient) id FROM actors;
CREATE TEMP TABLE sent AS SELECT id FROM public.send_chat_message_v3((SELECT id FROM room),'test message',gen_random_uuid());
SELECT is((SELECT count(*) FROM outing_chat_private.live_delivery_queue WHERE message_id=(SELECT id FROM sent)),2::bigint,'both participant inboxes queued transactionally');
SELECT is((SELECT count(*) FROM outing_chat_private.live_delivery_queue WHERE message_id=(SELECT id FROM sent) AND recipient=(SELECT outsider FROM actors)),0::bigint,'outsider excluded');
SELECT ok((SELECT bool_and(request_id IS NOT NULL) FROM outing_chat_private.live_delivery_queue WHERE message_id=(SELECT id FROM sent)),'HTTP requests queued before commit');
SELECT ok((SELECT bool_and(r.headers->>'X-Outing-Signature'=encode(extensions.hmac((r.headers->>'X-Outing-Time')||'.'||convert_from(r.body,'UTF8'),repeat('test-key-',5),'sha256'),'hex'))
  FROM net.http_request_queue r JOIN outing_chat_private.live_delivery_queue q ON r.id=q.request_id WHERE q.message_id=(SELECT id FROM sent)),'signature matches the exact queued HTTP bytes');
SELECT ok((SELECT bool_and(NOT EXISTS (SELECT FROM jsonb_array_elements(convert_from(r.body,'UTF8')::jsonb) row WHERE row ? 'text' OR row ? 'attachments'))
  FROM net.http_request_queue r JOIN outing_chat_private.live_delivery_queue q ON r.id=q.request_id WHERE q.message_id=(SELECT id FROM sent)),'payload carries only recipient and message identifiers');
SELECT * FROM finish();
ROLLBACK;
