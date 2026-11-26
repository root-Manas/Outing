BEGIN;
SET LOCAL search_path = public, extensions, pg_temp;
SELECT plan(6);

INSERT INTO outing_chat_private.live_delivery_config(singleton,endpoint,secret)
  VALUES(true,'https://worker.example.invalid/deliver',repeat('test-key-',5))
  ON CONFLICT(singleton) DO NOTHING;
CREATE TEMP TABLE actors AS SELECT gen_random_uuid() AS sender, gen_random_uuid() AS recipient;
INSERT INTO auth.users(id,raw_user_meta_data)
  SELECT unnest(ARRAY[sender,recipient]),'{}'::jsonb FROM actors;
SELECT set_config('request.jwt.claim.sub',(SELECT sender::text FROM actors),true);
CREATE TEMP TABLE test_message AS
  SELECT id FROM public.send_chat_message_v3(
    (SELECT public.get_or_create_direct_conversation_v3(recipient) FROM actors),'retry fixture',gen_random_uuid());
DELETE FROM outing_chat_private.live_delivery_queue WHERE message_id=(SELECT id FROM test_message);
CREATE TEMP TABLE envelopes AS
  WITH seeded AS (
    INSERT INTO outing_chat_private.live_delivery_queue(message_id,recipient,created_at,attempted_at,request_id)
      SELECT m.id,a.recipient,now()-f.age,now()-f.attempt,f.request
      FROM test_message m CROSS JOIN actors a CROSS JOIN (VALUES
        (-1::bigint,interval '3 minutes',interval '2 minutes'),
        (-2,interval '3 minutes',interval '2 minutes'),
        (-3,interval '3 minutes',interval '2 minutes'),
        (-4,interval '1 minute',interval '10 seconds'),
        (-5,interval '2 days',interval '2 days'),
        (NULL,interval '1 minute',NULL)
      ) f(request,age,attempt)
      RETURNING id,request_id
  ) SELECT * FROM seeded;
INSERT INTO net._http_response(id,status_code) VALUES(-1,202),(-2,500);
SELECT outing_chat_private.retry_live_delivery();

SELECT is((SELECT count(*) FROM outing_chat_private.live_delivery_queue q JOIN envelopes e USING(id)
  WHERE e.request_id=-1),0::bigint,'successful delivery is acknowledged before retry');
SELECT is((SELECT count(*) FROM outing_chat_private.live_delivery_queue q JOIN envelopes e USING(id)
  WHERE e.request_id=-5),0::bigint,'expired envelope is dropped');
SELECT ok((SELECT q.request_id>0 FROM outing_chat_private.live_delivery_queue q JOIN envelopes e USING(id)
  WHERE e.request_id=-2),'stale unsuccessful request is dispatched again');
SELECT ok((SELECT q.request_id>0 FROM outing_chat_private.live_delivery_queue q JOIN envelopes e USING(id)
  WHERE e.request_id=-3),'stale request without a response is dispatched again');
SELECT is((SELECT q.request_id FROM outing_chat_private.live_delivery_queue q JOIN envelopes e USING(id)
  WHERE e.request_id=-4),-4::bigint,'recent request remains in flight');
SELECT ok((SELECT q.request_id>0 FROM outing_chat_private.live_delivery_queue q JOIN envelopes e USING(id)
  WHERE e.request_id IS NULL),'pending request is dispatched');
SELECT * FROM finish();
ROLLBACK;
