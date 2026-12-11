ALTER TABLE public.outings ADD COLUMN IF NOT EXISTS cover_url text;

CREATE OR REPLACE FUNCTION outing_access_private.set_outing_cover(p_outing bigint, p_cover_url text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  UPDATE public.outings
  SET cover_url = nullif(btrim(p_cover_url), '')
  WHERE id = p_outing AND host_id = (SELECT auth.uid());
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Outing not found or not authorized';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_outing_cover_v1(p_outing bigint, p_cover_url text)
RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT outing_access_private.set_outing_cover(p_outing, p_cover_url);
$$;

REVOKE ALL ON FUNCTION public.set_outing_cover_v1(bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_outing_cover_v1(bigint, text) TO authenticated;
