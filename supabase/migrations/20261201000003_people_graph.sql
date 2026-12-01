CREATE SCHEMA outing_graph;
REVOKE ALL ON SCHEMA outing_graph FROM PUBLIC,anon,authenticated;

CREATE FUNCTION outing_graph.people_rank(p_viewer uuid,p_outing bigint DEFAULT NULL,p_exclude uuid[] DEFAULT '{}')
RETURNS TABLE(user_id uuid,display_name text,username text,city text,avatar_url text,
  shared_outings integer,shared_activities integer,mutual_follows integer,score numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  WITH viewer AS MATERIALIZED (
    SELECT p.id, nullif(lower(btrim(p.city)),'') AS city FROM public.profiles p
    WHERE p.id=p_viewer AND p.id=(SELECT auth.uid())
  ), peers AS (
    SELECT a.user_id, count(*)::integer AS outings,
      bool_or(o.start_time>=now()-interval '180 days') AS recent
    FROM viewer v JOIN public.outing_attendees own ON own.user_id=v.id AND own.status IN ('going','attended')
    JOIN public.outings o ON o.id=own.outing_id AND o.status<>'cancelled' AND o.start_time<=now()
    JOIN public.outing_attendees a ON a.outing_id=o.id AND a.user_id<>v.id AND a.status IN ('going','attended')
    WHERE outing_access_private.can_read_roster(o.id) AND public.can_open_shared_outing_v1(o.id)
    GROUP BY a.user_id
  ), interests AS (
    SELECT a.user_id,count(*)::integer AS activities
    FROM viewer v JOIN public.user_activities own ON own.user_id=v.id
    JOIN public.user_activities a ON a.activity_id=own.activity_id AND a.user_id<>v.id
    GROUP BY a.user_id
  ), reciprocal AS (
    SELECT f.following_id AS user_id FROM viewer v
    JOIN public.follows f ON f.follower_id=v.id AND f.status='accepted'
    JOIN public.follows back ON back.follower_id=f.following_id AND back.following_id=v.id AND back.status='accepted'
  ), candidates AS (
    SELECT user_id FROM peers UNION SELECT user_id FROM interests UNION SELECT user_id FROM reciprocal
  )
  SELECT p.id,coalesce(nullif(btrim(concat_ws(' ',p.first_name,p.last_name)),''),nullif(btrim(p.name),''),
      nullif(btrim(p.username),''),'Member') AS display_name,p.username,p.city,p.avatar_url,
    coalesce(peers.outings,0),coalesce(interests.activities,0),(reciprocal.user_id IS NOT NULL)::integer,
    (coalesce(peers.outings,0)*3 + least(coalesce(interests.activities,0),6) +
      (reciprocal.user_id IS NOT NULL)::integer*2 + coalesce(peers.recent,false)::integer*2 +
      coalesce(nullif(lower(btrim(p.city)),'')=v.city,false)::integer)::numeric AS score
  FROM candidates c JOIN public.profiles p ON p.id=c.user_id CROSS JOIN viewer v
  LEFT JOIN peers ON peers.user_id=c.user_id LEFT JOIN interests ON interests.user_id=c.user_id
  LEFT JOIN reciprocal ON reciprocal.user_id=c.user_id
  WHERE p.id<>v.id AND public.profile_visible_to_me_v1(p.id)
    AND NOT EXISTS (SELECT FROM unnest(p_exclude) e(uid) WHERE e.uid=p.id)
    AND (p_outing IS NULL OR NOT EXISTS (SELECT FROM public.outing_attendees a WHERE a.outing_id=p_outing AND a.user_id=p.id))
  ORDER BY score DESC,coalesce(peers.outings,0) DESC,p.id;
$$;
REVOKE ALL ON FUNCTION outing_graph.people_rank(uuid,bigint,uuid[]) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.suggest_people_v1(p_outing bigint DEFAULT NULL,p_exclude uuid[] DEFAULT '{}',p_limit integer DEFAULT 20)
RETURNS TABLE(user_id uuid,display_name text,username text,city text,avatar_url text,
  shared_outings integer,shared_activities integer,mutual_follows integer,score numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE viewer uuid := auth.uid();
BEGIN
  IF viewer IS NULL THEN RAISE insufficient_privilege; END IF;
  IF p_outing IS NOT NULL AND NOT EXISTS (SELECT FROM public.outings o WHERE o.id=p_outing AND o.host_id=viewer) THEN
    RAISE insufficient_privilege;
  END IF;
  RETURN QUERY SELECT r.* FROM outing_graph.people_rank(viewer,p_outing,p_exclude) r
    ORDER BY r.score DESC,r.shared_outings DESC,r.user_id LIMIT greatest(0,least(coalesce(p_limit,20),50));
END $$;

CREATE FUNCTION public.get_outing_social_proof_v1(p_ids bigint[])
RETURNS TABLE(id bigint,followed_going integer,mutual_going integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE viewer uuid := auth.uid();
BEGIN
  IF viewer IS NULL THEN RAISE insufficient_privilege; END IF;
  RETURN QUERY WITH permitted AS MATERIALIZED (
    SELECT r.id,min(r.ord) AS ord FROM unnest(p_ids[1:200]) WITH ORDINALITY r(id,ord)
    JOIN public.outings o ON o.id=r.id AND o.status<>'cancelled'
    WHERE public.can_open_shared_outing_v1(r.id)
      AND ((o.is_private IS FALSE AND o.join_mode='instant') OR outing_access_private.can_read_roster(r.id))
    GROUP BY r.id
  )
  SELECT o.id,t.followed,t.mutual
  FROM permitted o CROSS JOIN LATERAL (
    SELECT count(*)::integer AS followed,count(back.follower_id)::integer AS mutual
    FROM public.outing_attendees a
    JOIN public.follows f ON f.follower_id=viewer AND f.following_id=a.user_id AND f.status='accepted'
    LEFT JOIN public.follows back ON back.follower_id=a.user_id AND back.following_id=viewer AND back.status='accepted'
    WHERE a.outing_id=o.id AND a.user_id<>viewer AND a.status IN ('going','attended') AND public.profile_visible_to_me_v1(a.user_id)
  ) t ORDER BY o.ord;
END $$;
REVOKE ALL ON FUNCTION public.suggest_people_v1(bigint,uuid[],integer),public.get_outing_social_proof_v1(bigint[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.suggest_people_v1(bigint,uuid[],integer),public.get_outing_social_proof_v1(bigint[]) TO authenticated;
NOTIFY pgrst,'reload schema';

