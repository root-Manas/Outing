CREATE OR REPLACE FUNCTION outing_chat_private.retry_live_delivery() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  i integer;
BEGIN
  IF NOT EXISTS (SELECT FROM outing_chat_private.live_delivery_queue) THEN
    RETURN;
  END IF;

  DELETE FROM outing_chat_private.live_delivery_queue q USING net._http_response r
    WHERE q.request_id = r.id AND r.status_code BETWEEN 200 AND 299;
  DELETE FROM outing_chat_private.live_delivery_queue
    WHERE created_at < now() - interval '1 day';
  UPDATE outing_chat_private.live_delivery_queue SET request_id = NULL, attempted_at = NULL
    WHERE request_id IS NOT NULL AND attempted_at < now() - interval '90 seconds';

  IF EXISTS (SELECT FROM outing_chat_private.live_delivery_queue WHERE request_id IS NULL) THEN
    FOR i IN 1..8 LOOP
      EXIT WHEN NOT outing_chat_private.dispatch_live_batch();
    END LOOP;
  END IF;
END;
$$;
