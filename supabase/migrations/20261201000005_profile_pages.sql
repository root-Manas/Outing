CREATE FUNCTION outing_access_private.get_profile_summary(p_user_id uuid)
RETURNS TABLE(id uuid, name text, username text, city text, bio text, avatar_url text, activities text[],
  joined_at timestamptz, followers_count bigint, following_count bigint, posts_count bigint, hosted_count bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT p.id,p.name,p.username,p.city,p.bio,p.avatar_url,p.activities,u.created_at,
    (SELECT count(*) FROM public.follows f WHERE f.following_id=p.id AND f.status='accepted'
      AND public.profile_visible_to_me_v1(f.follower_id)),
    (SELECT count(*) FROM public.follows f WHERE f.follower_id=p.id AND f.status='accepted'
      AND public.profile_visible_to_me_v1(f.following_id)),
    (SELECT count(*) FROM public.posts post WHERE post.user_id=p.id
      AND (post.outing_id IS NULL OR public.can_open_shared_outing_v1(post.outing_id))),
    (SELECT count(*) FROM public.outings o WHERE o.host_id=p.id AND o.status<>'cancelled'
      AND (p.id=(SELECT auth.uid()) OR o.is_private IS FALSE))
  FROM public.get_user_profile_public_v1(p_user_id) p
  JOIN auth.users u ON u.id=p.id;
$$;
CREATE FUNCTION public.get_profile_summary_v1(p_user_id uuid)
RETURNS TABLE(id uuid, name text, username text, city text, bio text, avatar_url text, activities text[],
  joined_at timestamptz, followers_count bigint, following_count bigint, posts_count bigint, hosted_count bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT * FROM outing_access_private.get_profile_summary(p_user_id);
$$;

CREATE FUNCTION outing_access_private.get_profile_posts(p_user_id uuid, p_before timestamptz DEFAULT NULL, p_before_id bigint DEFAULT NULL)
RETURNS TABLE(id bigint, user_id uuid, text text, activity_id text, outing_id bigint, media_url text,
  media_kind public.media_kind, location_name text, created_at timestamptz, author_name text, author_avatar_url text,
  likes_count integer, comments_count integer, liked_by_me boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  WITH page AS MATERIALIZED (
    SELECT p.id,p.user_id,p.text,p.activity_id,p.outing_id,p.media_url,p.media_kind,p.location_name,p.created_at
    FROM public.posts p
    WHERE (SELECT auth.uid()) IS NOT NULL AND (SELECT public.profile_visible_to_me_v1(p_user_id))
      AND p.user_id=p_user_id AND (p.outing_id IS NULL OR public.can_open_shared_outing_v1(p.outing_id))
      AND ((p_before IS NULL AND p_before_id IS NULL) OR (p.created_at,p.id)<(p_before,p_before_id) AND p_before_id IS NOT NULL)
    ORDER BY p.created_at DESC,p.id DESC LIMIT 20
  )
  SELECT p.*,pr.name,pr.avatar_url,l.n,
    (SELECT count(*)::integer FROM public.post_comments c WHERE c.post_id=p.id),l.liked
  FROM page p JOIN public.profiles pr ON pr.id=p.user_id
  CROSS JOIN LATERAL (SELECT count(*)::integer AS n,coalesce(bool_or(l.user_id=(SELECT auth.uid())),false) AS liked
    FROM public.post_likes l WHERE l.post_id=p.id) l
  ORDER BY p.created_at DESC,p.id DESC;
$$;
CREATE FUNCTION public.get_profile_posts_v1(p_user_id uuid, p_before timestamptz DEFAULT NULL, p_before_id bigint DEFAULT NULL)
RETURNS TABLE(id bigint, user_id uuid, text text, activity_id text, outing_id bigint, media_url text,
  media_kind public.media_kind, location_name text, created_at timestamptz, author_name text, author_avatar_url text,
  likes_count integer, comments_count integer, liked_by_me boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT * FROM outing_access_private.get_profile_posts(p_user_id,p_before,p_before_id);
$$;

CREATE FUNCTION outing_access_private.get_profile_outings(p_user_id uuid, p_before timestamptz DEFAULT NULL, p_before_id bigint DEFAULT NULL)
RETURNS TABLE(id bigint, title text, start_time timestamptz, location_name text, activity_id text, max_attendees integer,
  attendance_count integer, status public.outing_status, join_mode text, is_private boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  WITH page AS MATERIALIZED (
    SELECT o.id,o.title,o.start_time,o.location_name,o.activity_id,o.max_attendees,o.status,o.join_mode,o.is_private
    FROM public.outings o
    WHERE (SELECT auth.uid()) IS NOT NULL AND (SELECT public.profile_visible_to_me_v1(p_user_id))
      AND o.host_id=p_user_id AND o.status<>'cancelled' AND (o.host_id=(SELECT auth.uid()) OR o.is_private IS FALSE)
      AND ((p_before IS NULL AND p_before_id IS NULL) OR (o.start_time,o.id)<(p_before,p_before_id) AND p_before_id IS NOT NULL)
    ORDER BY o.start_time DESC,o.id DESC LIMIT 20
  )
  SELECT o.id,o.title,o.start_time,o.location_name,o.activity_id,o.max_attendees,
    (SELECT count(*)::integer FROM public.outing_attendees a WHERE a.outing_id=o.id AND a.status IN ('going','attended')),
    o.status,o.join_mode,o.is_private
  FROM page o ORDER BY o.start_time DESC,o.id DESC;
$$;
CREATE FUNCTION public.get_profile_outings_v1(p_user_id uuid, p_before timestamptz DEFAULT NULL, p_before_id bigint DEFAULT NULL)
RETURNS TABLE(id bigint, title text, start_time timestamptz, location_name text, activity_id text, max_attendees integer,
  attendance_count integer, status public.outing_status, join_mode text, is_private boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT * FROM outing_access_private.get_profile_outings(p_user_id,p_before,p_before_id);
$$;

CREATE FUNCTION outing_access_private.get_profile_connections(p_user_id uuid, p_kind text, p_after uuid DEFAULT NULL)
RETURNS TABLE(id uuid, name text, username text, avatar_url text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  WITH edges AS (
    SELECT f.follower_id AS peer FROM public.follows f
    WHERE p_kind='followers' AND f.following_id=p_user_id AND f.status='accepted'
    UNION ALL
    SELECT f.following_id FROM public.follows f
    WHERE p_kind='following' AND f.follower_id=p_user_id AND f.status='accepted'
  )
  SELECT p.id,coalesce(nullif(btrim(concat_ws(' ',p.first_name,p.last_name)),''),nullif(p.name,''),nullif(p.username,''),'Member'),
    p.username,p.avatar_url
  FROM edges e JOIN public.profiles p ON p.id=e.peer
  WHERE p_user_id=(SELECT auth.uid()) AND public.profile_visible_to_me_v1(p.id) AND (p_after IS NULL OR p.id>p_after)
  ORDER BY p.id LIMIT 20;
$$;
CREATE FUNCTION public.get_profile_connections_v1(p_user_id uuid, p_kind text, p_after uuid DEFAULT NULL)
RETURNS TABLE(id uuid, name text, username text, avatar_url text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT * FROM outing_access_private.get_profile_connections(p_user_id,p_kind,p_after);
$$;

CREATE FUNCTION outing_access_private.get_my_blocked_profiles(p_after uuid DEFAULT NULL)
RETURNS TABLE(user_id uuid, display_name text, username text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT b.blocked_id,coalesce(nullif(btrim(concat_ws(' ',p.first_name,p.last_name)),''),nullif(p.name,''),nullif(p.username,''),'Member'),
    p.username
  FROM public.blocks b LEFT JOIN public.profiles p ON p.id=b.blocked_id
    AND NOT EXISTS (SELECT FROM public.user_settings s WHERE s.user_id=p.id AND s.profile_private)
    AND NOT EXISTS (SELECT FROM public.blocks reverse_block WHERE reverse_block.blocker_id=p.id AND reverse_block.blocked_id=b.blocker_id)
  WHERE b.blocker_id=(SELECT auth.uid()) AND (p_after IS NULL OR b.blocked_id>p_after)
  ORDER BY b.blocked_id LIMIT 20;
$$;
CREATE FUNCTION public.get_my_blocked_profiles_v1(p_after uuid DEFAULT NULL)
RETURNS TABLE(user_id uuid, display_name text, username text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT * FROM outing_access_private.get_my_blocked_profiles(p_after);
$$;

REVOKE ALL ON FUNCTION public.get_profile_summary_v1(uuid),public.get_profile_posts_v1(uuid,timestamptz,bigint),
  public.get_profile_outings_v1(uuid,timestamptz,bigint),public.get_profile_connections_v1(uuid,text,uuid),
  public.get_my_blocked_profiles_v1(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_profile_summary_v1(uuid),public.get_profile_posts_v1(uuid,timestamptz,bigint),
  public.get_profile_outings_v1(uuid,timestamptz,bigint),public.get_profile_connections_v1(uuid,text,uuid),
  public.get_my_blocked_profiles_v1(uuid) TO authenticated;
ALTER TABLE outing_ops_private.reports ADD COLUMN account_deletion boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX open_account_deletion_by_owner ON outing_ops_private.reports(reporter)
  WHERE account_deletion AND state IN ('open','in_review');

CREATE FUNCTION outing_ops_private.get_my_account_deletion_request() RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT id FROM outing_ops_private.reports WHERE reporter=(SELECT auth.uid()) AND account_deletion
    AND state IN ('open','in_review');
$$;
CREATE FUNCTION public.get_my_account_deletion_request_v1() RETURNS bigint
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT outing_ops_private.get_my_account_deletion_request();
$$;

CREATE FUNCTION outing_ops_private.request_my_account_deletion() RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  owner_id uuid := auth.uid();
  receipt bigint;
BEGIN
  IF owner_id IS NULL THEN RAISE insufficient_privilege; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(owner_id::text,7121));
  SELECT public.get_my_account_deletion_request_v1() INTO receipt;
  IF receipt IS NULL THEN
    receipt := outing_ops_private.submit(gen_random_uuid(),'issue',NULL,'App issue',
      'Account deletion requested by the signed-in account owner.');
    UPDATE outing_ops_private.reports SET account_deletion=true WHERE id=receipt;
  END IF;
  RETURN receipt;
END $$;
CREATE FUNCTION public.request_my_account_deletion_v1() RETURNS bigint
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT outing_ops_private.request_my_account_deletion();
$$;

REVOKE ALL ON FUNCTION public.get_my_account_deletion_request_v1(),public.request_my_account_deletion_v1() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_account_deletion_request_v1(),public.request_my_account_deletion_v1() TO authenticated;
REVOKE ALL ON FUNCTION outing_access_private.get_profile_summary(uuid),
  outing_access_private.get_profile_posts(uuid,timestamptz,bigint),
  outing_access_private.get_profile_outings(uuid,timestamptz,bigint),
  outing_access_private.get_profile_connections(uuid,text,uuid),
  outing_access_private.get_my_blocked_profiles(uuid),
  outing_ops_private.get_my_account_deletion_request(),
  outing_ops_private.request_my_account_deletion() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION outing_access_private.get_profile_summary(uuid),
  outing_access_private.get_profile_posts(uuid,timestamptz,bigint),
  outing_access_private.get_profile_outings(uuid,timestamptz,bigint),
  outing_access_private.get_profile_connections(uuid,text,uuid),
  outing_access_private.get_my_blocked_profiles(uuid),
  outing_ops_private.get_my_account_deletion_request(),
  outing_ops_private.request_my_account_deletion() TO authenticated;
NOTIFY pgrst,'reload schema';
