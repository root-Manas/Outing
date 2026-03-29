-- Create or fetch a direct conversation between the authenticated user and target user.
-- This function is SECURITY DEFINER to safely bypass participant-insert RLS for the pair.

CREATE OR REPLACE FUNCTION public.get_or_create_direct_conversation_v1(p_target_user_id UUID)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_conversation_id BIGINT;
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

GRANT EXECUTE ON FUNCTION public.get_or_create_direct_conversation_v1(UUID) TO authenticated;
