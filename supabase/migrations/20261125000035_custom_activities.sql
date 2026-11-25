CREATE OR REPLACE FUNCTION public.create_custom_activity_v1(p_owner uuid, p_label text, p_emoji text)
RETURNS public.activities
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  owner_id uuid := auth.uid();
  activity_label text := btrim(p_label);
  activity_id text;
  activity public.activities;
BEGIN
  IF owner_id IS NULL OR owner_id IS DISTINCT FROM p_owner THEN RAISE EXCEPTION 'Sign in to create an activity'; END IF;
  IF activity_label IS NULL OR char_length(activity_label) NOT BETWEEN 1 AND 30 THEN
    RAISE EXCEPTION 'Activity names must contain 1 to 30 characters';
  END IF;
  IF p_emoji IS NULL OR char_length(p_emoji) NOT BETWEEN 1 AND 16 THEN
    RAISE EXCEPTION 'Choose an activity emoji';
  END IF;
  activity_id := 'custom:' || owner_id::text || ':' || encode(sha256(convert_to(lower(activity_label), 'UTF8')), 'hex');
  INSERT INTO public.activities(id, label, emoji, category)
  VALUES (activity_id, activity_label, p_emoji, 'Other')
  ON CONFLICT (id) DO NOTHING;
  SELECT * INTO STRICT activity FROM public.activities WHERE id = activity_id;
  RETURN activity;
END;
$$;

REVOKE ALL ON FUNCTION public.create_custom_activity_v1(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_custom_activity_v1(uuid, text, text) TO authenticated;
