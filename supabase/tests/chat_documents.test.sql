BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions,pg_temp;
SELECT plan(13);
CREATE TEMP TABLE people AS SELECT gen_random_uuid() AS sender, gen_random_uuid() AS recipient,gen_random_uuid() AS outsider;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT unnest(ARRAY[sender,recipient,outsider]),'{}'::jsonb FROM people;
SELECT set_config('request.jwt.claim.sub',(SELECT sender::text FROM people),true);
CREATE TEMP TABLE thread AS SELECT public.get_or_create_direct_conversation_v3(recipient) AS id FROM people;
GRANT SELECT ON people,thread TO authenticated;

INSERT INTO storage.objects(bucket_id,name,owner_id) SELECT 'chat-documents',id::text || '/9',(SELECT sender::text FROM people) FROM thread;
INSERT INTO storage.objects(bucket_id,name,owner_id) SELECT 'chat-photos',id::text || '/1',(SELECT sender::text FROM people) FROM thread;
INSERT INTO storage.objects(bucket_id,name,user_metadata) SELECT 'chat-photos',id::text || '/2',jsonb_build_object('outing_sender',(SELECT sender FROM people),'outing_format','jpeg-v1') FROM thread;
SET LOCAL ROLE authenticated;
SELECT throws_ok($$INSERT INTO storage.objects(bucket_id,name,owner_id) SELECT 'chat-documents',id::text || '/3',auth.uid()::text FROM thread$$,
  '42501',NULL,'old clients cannot upload documents');
SELECT throws_ok($$INSERT INTO storage.objects(bucket_id,name,owner_id,user_metadata) SELECT 'chat-photos',id::text || '/4',auth.uid()::text,'{"outing_format":"jpeg-v1"}' FROM thread$$,
  '42501',NULL,'direct uploads including forged checks cannot publish photos');
SELECT throws_ok($$SELECT public.send_chat_message_v3((SELECT id FROM thread),'Document',gen_random_uuid(),NULL,'[{"type":"file","id":9,"name":"file.pdf"}]'::jsonb)$$,
  '23514',NULL,'cannot send new document attachments');
SELECT is((SELECT count(*) FROM storage.objects WHERE bucket_id='chat-documents' AND name=(SELECT id::text || '/9' FROM thread)),0::bigint,'old document bytes are unavailable');
SELECT is((SELECT count(*) FROM storage.objects WHERE bucket_id='chat-photos' AND name=(SELECT id::text || '/1' FROM thread)),0::bigint,'legacy raw photo is withheld even from its uploader');
SELECT ok(public.can_rebuild_legacy_chat_photo_v1((SELECT id FROM thread),1),'sender can request a legacy photo rebuild');
SELECT is((SELECT count(*) FROM storage.objects WHERE bucket_id='chat-photos' AND name=(SELECT id::text || '/2' FROM thread)),1::bigint,'sender sees their processed upload');
SELECT set_config('request.jwt.claim.sub',(SELECT recipient::text FROM people),true);
SELECT ok(NOT public.can_rebuild_legacy_chat_photo_v1((SELECT id FROM thread),1),'recipient cannot rebuild an unsent photo');
SELECT is((SELECT count(*) FROM storage.objects WHERE bucket_id='chat-photos' AND name=(SELECT id::text || '/2' FROM thread)),0::bigint,'recipient cannot read processed drafts');
SELECT set_config('request.jwt.claim.sub',(SELECT sender::text FROM people),true);
SELECT public.send_chat_message_v3((SELECT id FROM thread),'Photos',gen_random_uuid(),NULL,'[{"type":"image","id":1,"name":"legacy.jpg"},{"type":"image","id":2,"name":"photo.jpg"}]'::jsonb);
SELECT set_config('request.jwt.claim.sub',(SELECT recipient::text FROM people),true);
SELECT is((SELECT count(*) FROM storage.objects WHERE bucket_id='chat-photos' AND name=(SELECT id::text || '/2' FROM thread)),1::bigint,'recipient can see shared processed photo');
SELECT ok(public.can_rebuild_legacy_chat_photo_v1((SELECT id FROM thread),1),'recipient can request rebuild of a shared legacy photo');
SELECT set_config('request.jwt.claim.sub',(SELECT outsider::text FROM people),true);
SELECT ok(NOT public.can_rebuild_legacy_chat_photo_v1((SELECT id FROM thread),1),'outsider cannot request legacy photo rebuild');
SELECT is((SELECT count(*) FROM storage.objects WHERE bucket_id='chat-photos' AND name=(SELECT id::text || '/2' FROM thread)),0::bigint,'outsider cannot fetch processed photo');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
