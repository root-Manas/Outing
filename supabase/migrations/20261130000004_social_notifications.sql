CREATE FUNCTION outing_chat_private.actor_label(p_first text,p_username text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
  SELECT coalesce(
    nullif(left(trim(regexp_replace(translate(p_first,U&'\202A\202B\202C\202D\202E\2066\2067\2068\2069',''),'[[:cntrl:][:space:]]+',' ','g')),40),''),
    CASE WHEN p_username ~ '^[a-zA-Z0-9_.]{1,40}$' THEN '@'||p_username END)
$$;

CREATE FUNCTION outing_chat_private.compose_inbox_notification() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor text;
  event text := NEW.metadata->>'event';
BEGIN
  IF NEW.actor_user_id IS NULL THEN RETURN NEW; END IF;
  IF NEW.actor_user_id=NEW.recipient_user_id OR EXISTS (
    SELECT FROM public.blocks WHERE (blocker_id,blocked_id) IN
      ((NEW.actor_user_id,NEW.recipient_user_id),(NEW.recipient_user_id,NEW.actor_user_id))
  ) THEN RETURN NULL; END IF;

  SELECT outing_chat_private.actor_label(p.first_name,p.username) INTO actor FROM public.profiles p
  WHERE p.id=NEW.actor_user_id AND NOT EXISTS (
    SELECT FROM public.user_settings s WHERE s.user_id=p.id AND s.profile_private
  );
  actor:=coalesce(actor,'Someone');
  IF NEW.type='system' AND NEW.outing_id IS NOT NULL AND EXISTS (
    SELECT FROM public.outing_attendees a WHERE a.outing_id=NEW.outing_id
      AND a.user_id=NEW.recipient_user_id AND a.status='invited'
  ) THEN
    event:='outing_invite';
    NEW.metadata:=NEW.metadata||jsonb_build_object('event',event);
    NEW.message:=actor||' invited you to an outing.';
  ELSIF NEW.type='outing_request' THEN
    event:=CASE NEW.metadata->>'status' WHEN 'pending' THEN 'outing_join_request'
      WHEN 'going' THEN 'outing_joined' WHEN 'cancelled' THEN 'outing_left' END;
    IF event IS NULL THEN RETURN NULL; END IF;
    NEW.metadata:=NEW.metadata||jsonb_build_object('event',event);
    NEW.message:=actor||CASE event WHEN 'outing_join_request' THEN ' asked to join your outing.'
      WHEN 'outing_joined' THEN ' joined your outing.' ELSE ' left your outing.' END;
  ELSE
    NEW.message:=CASE NEW.type
      WHEN 'like' THEN actor||' liked your post.'
      WHEN 'comment' THEN actor||CASE WHEN event='comment_reply' THEN ' replied to your comment.' ELSE ' commented on your post.' END
      WHEN 'follow' THEN actor||' started following you.'
      WHEN 'follow_request' THEN actor||' asked to follow you.'
      WHEN 'chat' THEN actor||' sent you a message.'
      WHEN 'outing_approved' THEN 'Your host approved your request to join.'
      WHEN 'outing_declined' THEN 'Your host declined your request to join.'
      ELSE NEW.message END;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER compose_inbox_before_insert BEFORE INSERT ON public.user_notifications
FOR EACH ROW EXECUTE FUNCTION outing_chat_private.compose_inbox_notification();

CREATE OR REPLACE FUNCTION public.notify_outing_attendance_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE host uuid;
BEGIN
  IF NEW.status NOT IN ('pending','going','cancelled') THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND (OLD.status=NEW.status OR (NEW.status='cancelled' AND OLD.status<>'going')) THEN RETURN NEW; END IF;
  IF TG_OP='INSERT' AND NEW.status='cancelled' THEN RETURN NEW; END IF;
  SELECT o.host_id INTO host FROM public.outings o WHERE o.id=NEW.outing_id;
  IF host IS NULL OR host=NEW.user_id OR host=auth.uid() THEN RETURN NEW; END IF;
  INSERT INTO public.user_notifications(recipient_user_id,actor_user_id,type,outing_id,metadata)
  VALUES(host,NEW.user_id,'outing_request',NEW.outing_id,jsonb_build_object('status',NEW.status));
  RETURN NEW;
END;
$$;

CREATE FUNCTION outing_chat_private.notify_post_comment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  post_owner uuid;
  linked_outing bigint;
  parent_owner uuid;
BEGIN
  IF NEW.user_id IS NULL THEN RETURN NEW; END IF;
  SELECT p.user_id,p.outing_id INTO post_owner,linked_outing FROM public.posts p WHERE p.id=NEW.post_id;
  IF post_owner IS NULL THEN RETURN NEW; END IF;
  IF NEW.parent_id IS NOT NULL THEN
    SELECT c.user_id INTO parent_owner FROM public.post_comments c WHERE c.id=NEW.parent_id AND c.post_id=NEW.post_id;
  END IF;
  IF post_owner<>NEW.user_id THEN
    INSERT INTO public.user_notifications(recipient_user_id,actor_user_id,type,post_id,metadata)
    VALUES(post_owner,NEW.user_id,'comment',NEW.post_id,jsonb_build_object('comment_id',NEW.id,'event',
      CASE WHEN parent_owner=post_owner THEN 'comment_reply' ELSE 'comment' END));
  END IF;
  IF parent_owner IS NOT NULL AND parent_owner NOT IN (post_owner,NEW.user_id)
    AND NOT EXISTS (SELECT FROM public.user_settings s WHERE s.user_id=post_owner AND s.profile_private)
    AND NOT EXISTS (SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id) IN ((post_owner,parent_owner),(parent_owner,post_owner)))
    AND (linked_outing IS NULL OR EXISTS (
      SELECT FROM public.outings o WHERE o.id=linked_outing AND NOT coalesce(o.is_private,true)
        AND NOT EXISTS (SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id) IN ((o.host_id,parent_owner),(parent_owner,o.host_id)))
        AND NOT EXISTS (SELECT FROM public.user_settings s WHERE s.user_id=o.host_id AND s.profile_private)
    )) THEN
    INSERT INTO public.user_notifications(recipient_user_id,actor_user_id,type,post_id,metadata)
    VALUES(parent_owner,NEW.user_id,'comment',NEW.post_id,jsonb_build_object('comment_id',NEW.id,'event','comment_reply'));
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER notify_post_comment AFTER INSERT ON public.post_comments
FOR EACH ROW EXECUTE FUNCTION outing_chat_private.notify_post_comment();

CREATE FUNCTION public.claim_push_deliveries_v2(p_environments text[],p_notification bigint DEFAULT NULL)
RETURNS TABLE(notification_id text,device_id bigint,attempt integer,token text,environment text,kind text,event text,actor_label text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  DELETE FROM outing_chat_private.push_deliveries q USING public.user_notifications n
    WHERE q.notification_id=n.id AND q.available_at<=now()
    AND (p_notification IS NULL OR q.notification_id=p_notification)
    AND (EXISTS (SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id) IN
      ((n.actor_user_id,n.recipient_user_id),(n.recipient_user_id,n.actor_user_id))) OR
      (n.type='chat' AND NOT EXISTS (SELECT FROM public.conversation_participants cp WHERE
        cp.user_id=n.recipient_user_id AND cp.conversation_id=n.conversation_id)));
  RETURN QUERY
  WITH claimed AS (
    SELECT c.*,n.actor_user_id,n.recipient_user_id,n.metadata,n.post_id
    FROM public.claim_push_deliveries_v1(p_environments,p_notification) c JOIN public.user_notifications n ON n.id=c.notification_id
  )
  SELECT c.notification_id::text,c.device_id,c.attempt,c.token,c.environment,c.kind,c.metadata->>'event',
    CASE WHEN c.kind IN ('like','comment','follow')
      AND NOT EXISTS (SELECT FROM public.user_settings s WHERE s.user_id IN(c.actor_user_id,c.recipient_user_id) AND s.profile_private)
      AND (c.kind='follow' OR EXISTS(SELECT FROM public.posts p WHERE p.id=c.post_id AND p.outing_id IS NULL
        AND p.user_id=c.recipient_user_id))
      THEN outing_chat_private.actor_label(a.first_name,a.username) END
  FROM claimed c LEFT JOIN public.profiles a ON a.id=c.actor_user_id;
END;
$$;
REVOKE ALL ON FUNCTION outing_chat_private.actor_label(text,text),outing_chat_private.compose_inbox_notification(),
  outing_chat_private.notify_post_comment(),public.claim_push_deliveries_v2(text[],bigint) FROM PUBLIC,anon,authenticated;
REVOKE UPDATE ON public.user_notifications FROM PUBLIC,anon,authenticated;
GRANT UPDATE(read_at) ON public.user_notifications TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_push_deliveries_v2(text[],bigint) TO service_role;
NOTIFY pgrst,'reload schema';
