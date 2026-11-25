-- A block applies to both directions of a direct conversation.
CREATE FUNCTION public.enforce_direct_message_block_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.conversations c
    JOIN public.conversation_participants p ON p.conversation_id = c.id
    JOIN public.blocks b ON (b.blocker_id, b.blocked_id) IN
      ((NEW.sender_id, p.user_id), (p.user_id, NEW.sender_id))
    WHERE c.id = NEW.conversation_id AND c.type = 'direct'
  ) THEN RAISE EXCEPTION 'Direct messages unavailable'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER enforce_direct_message_block BEFORE INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.enforce_direct_message_block_v1();

CREATE FUNCTION public.apply_social_action_v1(p_owner uuid, p_target uuid, p_action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_owner OR p_target IS NULL OR p_target = p_owner
    THEN RAISE EXCEPTION 'Invalid member'; END IF;
  -- Serialize opposing actions on the same pair of accounts.
  PERFORM pg_advisory_xact_lock(hashtextextended(least(p_owner,p_target)::text || greatest(p_owner,p_target)::text, 0));
  CASE p_action
    WHEN 'follow' THEN
      IF EXISTS (SELECT FROM public.user_settings WHERE user_id = p_target AND profile_private)
        THEN RAISE EXCEPTION 'Follow unavailable'; END IF;
      IF EXISTS (SELECT FROM public.blocks WHERE (blocker_id,blocked_id) IN ((p_owner,p_target),(p_target,p_owner)))
        THEN RAISE EXCEPTION 'Follow unavailable'; END IF;
      INSERT INTO public.follows(follower_id,following_id,status) VALUES(p_owner,p_target,'accepted')
        ON CONFLICT DO NOTHING;
    WHEN 'unfollow' THEN
      DELETE FROM public.follows WHERE follower_id = p_owner AND following_id = p_target;
    WHEN 'block' THEN
      INSERT INTO public.blocks(blocker_id,blocked_id) VALUES(p_owner,p_target) ON CONFLICT DO NOTHING;
      DELETE FROM public.follows WHERE (follower_id,following_id) IN ((p_owner,p_target),(p_target,p_owner));
    WHEN 'unblock' THEN
      DELETE FROM public.blocks WHERE blocker_id = p_owner AND blocked_id = p_target;
    ELSE RAISE EXCEPTION 'Unknown action';
  END CASE;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_direct_message_block_v1() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_social_action_v1(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_social_action_v1(uuid,uuid,text) TO authenticated;
-- Relationship writes must update both sides of a block atomically.
REVOKE INSERT, UPDATE, DELETE ON public.blocks, public.follows FROM PUBLIC, anon, authenticated;
