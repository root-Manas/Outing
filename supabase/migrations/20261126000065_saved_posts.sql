CREATE TABLE outing_access_private.saved_posts (
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  post_id bigint NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, post_id)
);
CREATE INDEX saved_posts_post_idx ON outing_access_private.saved_posts(post_id);
ALTER TABLE outing_access_private.saved_posts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON outing_access_private.saved_posts FROM PUBLIC, anon, authenticated;
GRANT SELECT,INSERT,DELETE ON outing_access_private.saved_posts TO authenticated;
CREATE POLICY own_saved_reads ON outing_access_private.saved_posts FOR SELECT TO authenticated
  USING (owner_id = (SELECT auth.uid()));
CREATE POLICY own_saved_inserts ON outing_access_private.saved_posts FOR INSERT TO authenticated
  WITH CHECK (owner_id = (SELECT auth.uid()) AND outing_access_private.can_open_post(post_id));
CREATE POLICY own_saved_deletes ON outing_access_private.saved_posts FOR DELETE TO authenticated
  USING (owner_id = (SELECT auth.uid()));

CREATE FUNCTION public.sync_saved_posts_v1(p_owner uuid, p_save bigint[] DEFAULT '{}', p_remove bigint[] DEFAULT '{}')
RETURNS bigint[] LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
  IF p_owner IS NULL OR p_owner IS DISTINCT FROM (SELECT auth.uid()) THEN
    RAISE SQLSTATE '42501' USING MESSAGE='Account changed';
  END IF;
  IF cardinality(p_save)>250 OR cardinality(p_remove)>250 THEN RAISE EXCEPTION 'Batch too large'; END IF;
  IF cardinality(p_remove)>0 THEN
    DELETE FROM outing_access_private.saved_posts WHERE owner_id=p_owner AND post_id=ANY(p_remove);
  END IF;
  IF cardinality(p_save)>0 THEN
    INSERT INTO outing_access_private.saved_posts(owner_id,post_id)
      SELECT p_owner,id FROM (SELECT DISTINCT unnest(p_save) AS id) ids
      WHERE outing_access_private.can_open_post(id) ON CONFLICT DO NOTHING;
  END IF;
  RETURN ARRAY(SELECT post_id FROM outing_access_private.saved_posts WHERE owner_id=p_owner
    AND outing_access_private.can_open_post(post_id) ORDER BY saved_at DESC,post_id DESC);
END;
$$;

CREATE FUNCTION public.read_saved_posts_v1(p_ids bigint[]) RETURNS SETOF jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT public.get_shared_item_v1('post',s.post_id) FROM outing_access_private.saved_posts s
  WHERE s.owner_id=(SELECT auth.uid()) AND s.post_id=ANY(p_ids[1:50]);
$$;
REVOKE ALL ON FUNCTION public.sync_saved_posts_v1(uuid,bigint[],bigint[]),public.read_saved_posts_v1(bigint[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sync_saved_posts_v1(uuid,bigint[],bigint[]),public.read_saved_posts_v1(bigint[]) TO authenticated;
NOTIFY pgrst,'reload schema';
