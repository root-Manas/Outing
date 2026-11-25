BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions, pg_temp;

SELECT plan(7);
SELECT is((SELECT public FROM storage.buckets WHERE id = 'chat-documents'), false, 'document bucket is private');
SELECT is((SELECT file_size_limit FROM storage.buckets WHERE id = 'chat-documents'), 8388608::bigint, 'document upload limit');

CREATE TEMP TABLE document_users AS SELECT gen_random_uuid() AS sender, gen_random_uuid() AS recipient, gen_random_uuid() AS other_user;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT id,'{}'::jsonb FROM document_users f
  CROSS JOIN LATERAL unnest(ARRAY[f.sender,f.recipient,f.other_user]) AS id;
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT sender::text FROM document_users),true); END $$;
CREATE TEMP TABLE document_chat AS SELECT public.get_or_create_direct_conversation_v3(recipient) AS id FROM document_users;
GRANT SELECT ON document_users, document_chat TO authenticated;
SET LOCAL ROLE authenticated;

INSERT INTO storage.objects(bucket_id,name,owner_id)
 SELECT 'chat-documents',id::text || '/123',auth.uid()::text FROM document_chat;
SELECT is((SELECT count(*) FROM storage.objects WHERE bucket_id='chat-documents' AND name=(SELECT id::text || '/123' FROM document_chat)),1::bigint,'member can upload a document for their chat');

DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT recipient::text FROM document_users),true); END $$;
SELECT is((SELECT count(*) FROM storage.objects WHERE bucket_id='chat-documents' AND name=(SELECT id::text || '/123' FROM document_chat)),0::bigint,'recipient cannot read an unshared draft');

DO $$ BEGIN
  PERFORM set_config('request.jwt.claim.sub',(SELECT sender::text FROM document_users),true);
  PERFORM public.send_chat_message_v3((SELECT id FROM document_chat),'Document',gen_random_uuid(),NULL,'[{"id":123,"type":"file","name":"report.pdf"}]'::jsonb);
  PERFORM set_config('request.jwt.claim.sub',(SELECT recipient::text FROM document_users),true);
END $$;
SELECT is((SELECT count(*) FROM storage.objects WHERE bucket_id='chat-documents' AND name=(SELECT id::text || '/123' FROM document_chat)),1::bigint,'recipient can read a document attached to a message');
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT other_user::text FROM document_users),true); END $$;
SELECT is((SELECT count(*) FROM storage.objects WHERE bucket_id='chat-documents' AND name=(SELECT id::text || '/123' FROM document_chat)),0::bigint,'a nonparticipant cannot read the document');

DO $$ BEGIN
  PERFORM set_config('request.jwt.claim.sub',(SELECT sender::text FROM document_users),true);
  PERFORM public.delete_my_chat_message_v1((SELECT id FROM public.messages WHERE conversation_id=(SELECT id FROM document_chat)));
  PERFORM set_config('request.jwt.claim.sub',(SELECT recipient::text FROM document_users),true);
END $$;
SELECT is((SELECT count(*) FROM storage.objects WHERE bucket_id='chat-documents' AND name=(SELECT id::text || '/123' FROM document_chat)),0::bigint,'deleting the message removes recipient access');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
