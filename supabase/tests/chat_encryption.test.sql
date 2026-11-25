BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions, pg_temp;

SELECT plan(15);
SELECT ok(NOT has_schema_privilege('authenticated','outing_chat_private','USAGE'), 'app roles cannot access the private schema');
SELECT ok(NOT has_table_privilege('authenticated','outing_chat_private.message_key','SELECT'), 'app roles cannot read the key');
SELECT ok(NOT has_function_privilege('authenticated','public.chat_decrypt_text_v1(text)','EXECUTE'), 'the decryptor is not an app RPC');
SELECT is(public.chat_decrypt_text_v1('legacy plaintext'), 'legacy plaintext', 'legacy plaintext remains readable');
SELECT is(public.chat_decrypt_text_v1('enc:v1:@@'), 'enc:v1:@@', 'legacy prefix-only bypass rows remain readable');
SELECT is(public.chat_decrypt_text_v1('enc:v1:jA0ECQMCP+JrOiY5nyzy0lABmE2lf7ciPek4jm7uKlSHtrtVamlcErS2CaP5ZSgDDRoxk9NhExobOAsyD+0YYpnNNYW3tB4Xqnoq8BulJempm70f79Ku+UG1Htiv2UGD+w=='), 'Historical chat fixture', 'reads a ciphertext produced with the historical key');

CREATE TEMP TABLE chat_crypto_fixture AS SELECT gen_random_uuid() AS sender, gen_random_uuid() AS peer, gen_random_uuid() AS request_id;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT id,'{}'::jsonb FROM chat_crypto_fixture f CROSS JOIN LATERAL unnest(ARRAY[f.sender,f.peer]) AS id;
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT sender::text FROM chat_crypto_fixture),true); END $$;
CREATE TEMP TABLE crypto_conversation AS SELECT public.get_or_create_direct_conversation_v3(peer) AS id FROM chat_crypto_fixture;
GRANT SELECT ON chat_crypto_fixture,crypto_conversation TO authenticated;
SELECT is((SELECT public.get_or_create_direct_conversation_v3(peer) FROM chat_crypto_fixture),
          (SELECT id FROM crypto_conversation), 'first DM opens successfully and retries resolve to the same conversation');

SET LOCAL ROLE authenticated;
SELECT is((SELECT text FROM public.send_chat_message_v3((SELECT id FROM crypto_conversation),'enc:v1:hello',(SELECT request_id FROM chat_crypto_fixture))),
          'enc:v1:hello','send RPC preserves literal encryption prefixes');
SELECT is((SELECT text FROM public.send_chat_message_v3((SELECT id FROM crypto_conversation),'another value',(SELECT request_id FROM chat_crypto_fixture))),
          'enc:v1:hello','idempotent retry reads original plaintext');
SELECT ok((SELECT starts_with(text,'enc:v1:k2:') AND strpos(text,'hello') = 0 FROM public.messages WHERE conversation_id=(SELECT id FROM crypto_conversation)),
          'stored text uses the versioned installation key envelope');
SELECT is((SELECT text FROM public.get_messages_for_conversations_v1(ARRAY[(SELECT id FROM crypto_conversation)])), 'enc:v1:hello', 'participant read RPC round-trips the literal message');
SELECT is((SELECT text FROM public.edit_my_chat_message_v3((SELECT id FROM public.messages WHERE conversation_id=(SELECT id FROM crypto_conversation)),'enc:v1:k2:literal')),
          'enc:v1:k2:literal','edit RPC treats a new-key prefix as literal input');
SELECT is((SELECT text FROM public.get_messages_for_conversations_v1(ARRAY[(SELECT id FROM crypto_conversation)])), 'enc:v1:k2:literal', 'edited message is readable');
RESET ROLE;
SELECT isnt(public.chat_encrypt_text_v1('same'), public.chat_encrypt_text_v1('same'), 'separate encryptions use distinct randomness');
SELECT is(public.chat_decrypt_text_v1(public.chat_encrypt_text_v1('plain chat')), 'plain chat', 'ordinary text round-trips');
SELECT * FROM finish();
ROLLBACK;
