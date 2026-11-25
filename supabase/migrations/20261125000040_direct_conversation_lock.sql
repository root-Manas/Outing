-- hashtext returns int4. The two-key advisory-lock overload requires (int4, int4).
CREATE OR REPLACE FUNCTION public.get_or_create_direct_conversation_v2(
  p_target_user_id UUID
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_conversation_id BIGINT;
  v_lock_a INTEGER;
  v_lock_b INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;
  IF p_target_user_id IS NULL THEN
    RAISE EXCEPTION 'target_required';
  END IF;
  IF p_target_user_id = v_uid THEN
    RAISE EXCEPTION 'target_cannot_be_self';
  END IF;

  -- lock pair deterministically to avoid duplicate direct conversations
  v_lock_a := LEAST(hashtext(v_uid::text), hashtext(p_target_user_id::text));
  v_lock_b := GREATEST(hashtext(v_uid::text), hashtext(p_target_user_id::text));
  PERFORM pg_advisory_xact_lock(v_lock_a, v_lock_b);

  SELECT c.id
  INTO v_conversation_id
  FROM public.conversations c
  JOIN public.conversation_participants cp_me
    ON cp_me.conversation_id = c.id
   AND cp_me.user_id = v_uid
  JOIN public.conversation_participants cp_target
    ON cp_target.conversation_id = c.id
   AND cp_target.user_id = p_target_user_id
  WHERE c.type = 'direct'
  ORDER BY c.id
  LIMIT 1;

  IF v_conversation_id IS NULL THEN
    INSERT INTO public.conversations(type)
    VALUES ('direct')
    RETURNING id INTO v_conversation_id;

    INSERT INTO public.conversation_participants(conversation_id, user_id)
    VALUES
      (v_conversation_id, v_uid),
      (v_conversation_id, p_target_user_id)
    ON CONFLICT (conversation_id, user_id) DO NOTHING;
  END IF;

  RETURN v_conversation_id;
END;
$$;
