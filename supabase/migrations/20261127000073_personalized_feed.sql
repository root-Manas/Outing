-- Retrieve parallel candidate pools before counting engagement or reranking.
-- Keep a fixed pool across requests so offset pages slice the same ordered list.
SET LOCAL search_path=pg_catalog,extensions,public,pg_temp;
CREATE OR REPLACE FUNCTION public.get_feed(p_user_id uuid,p_lat float8,p_lng float8,p_radius_m float8 DEFAULT 50000,p_limit integer DEFAULT 20,p_offset integer DEFAULT 0)
RETURNS TABLE(id bigint,user_id uuid,text text,activity_id text,outing_id bigint,media_url text,media_kind public.media_kind,location_name text,
  location geography,created_at timestamptz,author_name text,author_avatar_url text,relevancy_score float8,likes_count integer,comments_count integer,liked_by_me boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,extensions,public,pg_temp AS $$
DECLARE
  viewer uuid := auth.uid();
  origin geography;
  radius_m float8 := greatest(1000,least(100000,coalesce(p_radius_m,20000)));
  page_size integer := greatest(1,least(coalesce(p_limit,20),100));
  skip_count integer := greatest(0,coalesce(p_offset,0));
BEGIN
  IF viewer IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  IF p_user_id IS DISTINCT FROM viewer THEN RAISE EXCEPTION 'user_mismatch'; END IF;
  IF p_lng BETWEEN -180 AND 180 AND p_lat BETWEEN -90 AND 90 THEN
    origin:=st_setsrid(st_makepoint(p_lng,p_lat),4326)::geography;
  END IF;
  RETURN QUERY
  WITH affinity AS MATERIALIZED (
    SELECT a.activity_id,outing_access_private.decayed_affinity(a.points,a.updated_at)/16 AS weight
    FROM outing_access_private.activity_affinity a WHERE a.owner_id=viewer AND a.updated_at>now()-interval '90 days'
  ), interests AS MATERIALIZED (
    SELECT ua.activity_id FROM public.user_activities ua WHERE ua.user_id=viewer
  ), preferred AS (
    SELECT a.activity_id,max(a.priority) priority FROM (
      SELECT af.activity_id,af.weight AS priority FROM affinity af WHERE af.weight>0
      UNION ALL SELECT i.activity_id,0.35 FROM interests i
    ) a GROUP BY a.activity_id ORDER BY priority DESC,a.activity_id LIMIT 12
  ), following AS MATERIALIZED (
    SELECT f.following_id FROM public.follows f WHERE f.follower_id=viewer AND f.status='accepted'
  ), eligible AS NOT MATERIALIZED (
    SELECT p.* FROM public.posts p WHERE public.profile_visible_to_me_v1(p.user_id)
      AND (p.outing_id IS NULL OR public.can_open_shared_outing_v1(p.outing_id))
  ), candidate_ids AS MATERIALIZED (
    (SELECT e.id FROM eligible e ORDER BY e.created_at DESC,e.id DESC LIMIT 160)
    UNION
    (SELECT e.id FROM eligible e WHERE origin IS NOT NULL AND st_dwithin(e.location,origin,radius_m)
       ORDER BY e.created_at DESC,e.id DESC LIMIT 60)
    UNION
    SELECT pick.id FROM preferred pr CROSS JOIN LATERAL (
      SELECT e.id FROM eligible e WHERE e.activity_id=pr.activity_id ORDER BY e.created_at DESC,e.id DESC LIMIT 12
    ) pick
    UNION
    (SELECT e.id FROM eligible e JOIN following f ON f.following_id=e.user_id ORDER BY e.created_at DESC,e.id DESC LIMIT 60)
  ), scored AS MATERIALIZED (
    SELECT p.id,p.user_id,p.activity_id,p.created_at,l.nlikes,c.ncomments,l.liked,
      coalesce(af.weight,0)*45 + CASE WHEN i.activity_id IS NULL THEN 0 ELSE 22 END
      + CASE WHEN f.following_id IS NULL THEN 0 ELSE 16 END
      + CASE WHEN origin IS NOT NULL AND p.location IS NOT NULL THEN 24*exp(-st_distance(origin,p.location)/radius_m)
          WHEN nullif(trim(p.location_name),'') IS NOT NULL AND lower(trim(p.location_name))=lower(trim(v.city)) THEN 10 ELSE 0 END
      + 24*exp(-greatest(0,extract(epoch FROM now()-p.created_at))::float8/172800)
      + least(14,4*ln(1.0+l.nlikes+2.0*c.ncomments)) AS base
    FROM candidate_ids ci JOIN public.posts p ON p.id=ci.id JOIN public.profiles v ON v.id=viewer
    LEFT JOIN interests i ON i.activity_id=p.activity_id
    LEFT JOIN affinity af ON af.activity_id=p.activity_id
    LEFT JOIN following f ON f.following_id=p.user_id
    CROSS JOIN LATERAL (SELECT count(*)::integer nlikes,coalesce(bool_or(pl.user_id=viewer),false) liked FROM public.post_likes pl WHERE pl.post_id=p.id) l
    CROSS JOIN LATERAL (SELECT count(*)::integer ncomments FROM public.post_comments pc WHERE pc.post_id=p.id) c
  ), diversified AS MATERIALIZED (
    SELECT s.*,s.base - least(24,(row_number() OVER (PARTITION BY s.user_id ORDER BY s.base DESC,s.created_at DESC,s.id DESC)-1)*8) AS score
    FROM scored s
  ), ranked_page AS MATERIALIZED (
    SELECT d.id,d.score,d.nlikes,d.ncomments,d.liked FROM diversified d
    ORDER BY d.score DESC,d.created_at DESC,d.id DESC LIMIT page_size OFFSET skip_count
  ), tail AS MATERIALIZED (
    SELECT e.id FROM eligible e WHERE NOT EXISTS (SELECT FROM candidate_ids ci WHERE ci.id=e.id)
    ORDER BY e.created_at DESC,e.id DESC
    LIMIT (SELECT page_size-count(*) FROM ranked_page)
    OFFSET (SELECT greatest(0,skip_count-count(*)) FROM candidate_ids)
  ), page AS (
    SELECT rp.*,false AS chronological FROM ranked_page rp
    UNION ALL
    SELECT t.id,0::float8,l.nlikes,c.ncomments,l.liked,true FROM tail t
    CROSS JOIN LATERAL (SELECT count(*)::integer nlikes,coalesce(bool_or(pl.user_id=viewer),false) liked FROM public.post_likes pl WHERE pl.post_id=t.id) l
    CROSS JOIN LATERAL (SELECT count(*)::integer ncomments FROM public.post_comments pc WHERE pc.post_id=t.id) c
  )
  SELECT p.id,p.user_id,p.text,p.activity_id,p.outing_id,p.media_url,p.media_kind,p.location_name,p.location,p.created_at,
    pr.name,pr.avatar_url,d.score,d.nlikes,d.ncomments,d.liked
  FROM page d JOIN public.posts p ON p.id=d.id JOIN public.profiles pr ON pr.id=p.user_id
  ORDER BY d.chronological,d.score DESC,p.created_at DESC,p.id DESC;
END;
$$;
NOTIFY pgrst,'reload schema';
