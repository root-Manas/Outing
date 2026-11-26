BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions,pg_temp;
SELECT plan(3);

-- pg_net only sends on commit. All fixture accounts, requests and messages roll back.
INSERT INTO outing_chat_private.live_delivery_config(singleton,endpoint,secret)
VALUES(true,'https://worker.example.invalid/deliver',repeat('test-key-',5))
ON CONFLICT(singleton) DO NOTHING;
CREATE TEMP TABLE chat_load_accounts AS SELECT n, gen_random_uuid() AS id FROM generate_series(1,1000) AS n;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT id,'{}'::jsonb FROM chat_load_accounts;
SELECT set_config('request.jwt.claim.sub',(SELECT id::text FROM chat_load_accounts WHERE n=1),true);
CREATE TEMP TABLE chat_load_room AS SELECT conversation_id FROM public.create_group_conversation_v1(
  'Group delivery fixture',ARRAY[(SELECT id FROM chat_load_accounts WHERE n=2)]);
INSERT INTO public.conversation_participants(conversation_id,user_id)
  SELECT r.conversation_id,a.id FROM chat_load_room r CROSS JOIN chat_load_accounts a WHERE a.n>2;
CREATE TEMP TABLE chat_load_message AS SELECT id FROM public.send_chat_message_v3(
  (SELECT conversation_id FROM chat_load_room),'group delivery fixture',gen_random_uuid());
CREATE TEMP TABLE chat_load_envelopes AS SELECT q.recipient,q.request_id FROM outing_chat_private.live_delivery_queue q
  JOIN chat_load_message m ON m.id=q.message_id;
SELECT is((SELECT count(DISTINCT recipient) FROM chat_load_envelopes),1000::bigint,'all group participants have an envelope');
SELECT is((SELECT count(*) FROM chat_load_envelopes WHERE request_id IS NOT NULL),1000::bigint,'all 1000 recipients are dispatched by the message transaction');
SELECT is((SELECT count(*) FROM net.http_request_queue WHERE id IN (SELECT request_id FROM chat_load_envelopes)),4::bigint,'four bounded HTTP requests are ready before commit');
SELECT * FROM finish();
ROLLBACK;
