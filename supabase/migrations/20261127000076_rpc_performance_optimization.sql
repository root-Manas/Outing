-- RPC performance optimization & covering indexes.
-- Preserves all existing function signatures, return types, auth.uid() checks,
-- SECURITY INVOKER/DEFINER attributes, grants, and RLS guarantees.

-- ---------------------------------------------------------------------------
-- 1. EXTENSIONS & COVERING INDEXES
-- ---------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

CREATE INDEX IF NOT EXISTS posts_created_at_id_desc_idx
  ON public.posts (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS posts_activity_created_at_id_desc_idx
  ON public.posts (activity_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS posts_user_created_at_id_desc_idx
  ON public.posts (user_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS outing_attendees_going_attended_outing_idx
  ON public.outing_attendees (outing_id)
  WHERE status IN ('going', 'attended');

CREATE INDEX IF NOT EXISTS outings_status_start_time_id_idx
  ON public.outings (status, start_time, id);

CREATE INDEX IF NOT EXISTS messages_conversation_updated_id_idx
  ON public.messages (conversation_id, updated_at, id);

CREATE INDEX IF NOT EXISTS profiles_search_trgm_idx
  ON public.profiles USING gin (
    lower(
      coalesce(name, '') || ' ' ||
      coalesce(username, '') || ' ' ||
      coalesce(city, '') || ' ' ||
      coalesce(first_name, '') || ' ' ||
      coalesce(last_name, '')
    ) extensions.gin_trgm_ops
  );

-- ---------------------------------------------------------------------------
-- 2. HELPER FUNCTIONS: WRAP auth.uid() IN (SELECT auth.uid()) & GROUP COUNTS
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.profile_visible_to_me_v1(target uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) = target OR (
    NOT EXISTS (SELECT 1 FROM public.user_settings s WHERE s.user_id = target AND s.profile_private)
    AND NOT EXISTS (
      SELECT 1 FROM public.blocks b
      WHERE (b.blocker_id, b.blocked_id) IN (((SELECT auth.uid()), target), (target, (SELECT auth.uid())))
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_open_shared_outing_v1(event_id bigint)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.outings o WHERE o.id = event_id
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker_id, b.blocked_id) IN (((SELECT auth.uid()), o.host_id), (o.host_id, (SELECT auth.uid())))
      )
      AND (
        NOT coalesce(o.is_private, false)
        OR o.host_id = (SELECT auth.uid())
        OR EXISTS (
          SELECT 1 FROM public.outing_attendees a
          WHERE a.outing_id = o.id AND a.user_id = (SELECT auth.uid())
            AND a.status IN ('invited', 'going', 'attended', 'missed')
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.get_outing_occupancy_v1(p_ids bigint[])
RETURNS TABLE(id bigint, attendance_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH visible AS (
    SELECT o.id
    FROM public.outings o
    WHERE (SELECT auth.uid()) IS NOT NULL
      AND o.id = ANY(p_ids[1:200])
      AND (
        NOT coalesce(o.is_private, false)
        OR o.host_id = (SELECT auth.uid())
        OR EXISTS (
          SELECT 1 FROM public.outing_attendees a
          WHERE a.outing_id = o.id AND a.user_id = (SELECT auth.uid())
            AND a.status IN ('invited', 'going', 'attended')
        )
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker_id, b.blocked_id) IN (((SELECT auth.uid()), o.host_id), (o.host_id, (SELECT auth.uid())))
      )
  ),
  counts AS (
    SELECT a.outing_id, count(*)::bigint AS attendance_count
    FROM public.outing_attendees a
    WHERE a.outing_id IN (SELECT v.id FROM visible v)
      AND a.status IN ('going', 'attended')
    GROUP BY a.outing_id
  )
  SELECT v.id, coalesce(c.attendance_count, 0)::bigint AS attendance_count
  FROM visible v
  LEFT JOIN counts c ON c.outing_id = v.id;
$$;

-- ---------------------------------------------------------------------------
-- 3. P0: get_feed
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_feed(
  p_user_id uuid,
  p_lat float8,
  p_lng float8,
  p_radius_m float8 DEFAULT 50000,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS TABLE(
  id bigint,
  user_id uuid,
  text text,
  activity_id text,
  outing_id bigint,
  media_url text,
  media_kind public.media_kind,
  location_name text,
  location public.geography,
  created_at timestamptz,
  author_name text,
  author_avatar_url text,
  relevancy_score float8,
  likes_count integer,
  comments_count integer,
  liked_by_me boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public, pg_temp
AS $$
DECLARE
  viewer uuid := auth.uid();
  origin public.geography;
  radius_m float8 := greatest(1000, least(100000, coalesce(p_radius_m, 20000)));
  page_size integer := greatest(1, least(coalesce(p_limit, 20), 100));
  skip_count integer := greatest(0, coalesce(p_offset, 0));
  v_ranked_count integer := 0;
BEGIN
  IF viewer IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  IF p_user_id IS DISTINCT FROM viewer THEN RAISE EXCEPTION 'user_mismatch'; END IF;

  IF p_lng BETWEEN -180 AND 180 AND p_lat BETWEEN -90 AND 90 THEN
    origin := st_setsrid(st_makepoint(p_lng, p_lat), 4326)::public.geography;
  END IF;

  RETURN QUERY
  WITH affinity AS (
    SELECT a.activity_id, outing_access_private.decayed_affinity(a.points, a.updated_at) / 16 AS weight
    FROM outing_access_private.activity_affinity a
    WHERE a.owner_id = viewer AND a.updated_at > now() - interval '90 days'
  ),
  interests AS (
    SELECT ua.activity_id
    FROM public.user_activities ua
    WHERE ua.user_id = viewer
  ),
  preferred AS (
    SELECT a.activity_id, max(a.priority) AS priority
    FROM (
      SELECT af.activity_id, af.weight AS priority FROM affinity af WHERE af.weight > 0
      UNION ALL
      SELECT i.activity_id, 0.35 FROM interests i
    ) a
    GROUP BY a.activity_id
    ORDER BY priority DESC, a.activity_id
    LIMIT 12
  ),
  following AS (
    SELECT f.following_id
    FROM public.follows f
    WHERE f.follower_id = viewer AND f.status = 'accepted'
  ),
  eligible AS NOT MATERIALIZED (
    SELECT p.*
    FROM public.posts p
    WHERE (
      p.user_id = viewer
      OR (
        NOT EXISTS (SELECT 1 FROM public.user_settings s WHERE s.user_id = p.user_id AND s.profile_private)
        AND NOT EXISTS (
          SELECT 1 FROM public.blocks b
          WHERE (b.blocker_id, b.blocked_id) IN ((viewer, p.user_id), (p.user_id, viewer))
        )
      )
    )
    AND (
      p.outing_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.outings o
        WHERE o.id = p.outing_id
          AND NOT EXISTS (
            SELECT 1 FROM public.blocks b
            WHERE (b.blocker_id, b.blocked_id) IN ((viewer, o.host_id), (o.host_id, viewer))
          )
          AND (
            NOT coalesce(o.is_private, false)
            OR o.host_id = viewer
            OR EXISTS (
              SELECT 1 FROM public.outing_attendees a
              WHERE a.outing_id = o.id AND a.user_id = viewer
                AND a.status IN ('invited', 'going', 'attended', 'missed')
            )
          )
      )
    )
  ),
  candidate_ids AS MATERIALIZED (
    (SELECT e.id FROM eligible e ORDER BY e.created_at DESC, e.id DESC LIMIT 160)
    UNION
    (SELECT e.id FROM eligible e WHERE origin IS NOT NULL AND st_dwithin(e.location, origin, radius_m)
       ORDER BY e.created_at DESC, e.id DESC LIMIT 60)
    UNION
    SELECT pick.id FROM preferred pr CROSS JOIN LATERAL (
      SELECT e.id FROM eligible e WHERE e.activity_id = pr.activity_id ORDER BY e.created_at DESC, e.id DESC LIMIT 12
    ) pick
    UNION
    (SELECT e.id FROM eligible e JOIN following f ON f.following_id = e.user_id ORDER BY e.created_at DESC, e.id DESC LIMIT 60)
  ),
  scored AS (
    SELECT
      p.id,
      p.user_id,
      p.activity_id,
      p.created_at,
      l.nlikes,
      c.ncomments,
      l.liked,
      coalesce(af.weight, 0) * 45
        + CASE WHEN i.activity_id IS NULL THEN 0 ELSE 22 END
        + CASE WHEN f.following_id IS NULL THEN 0 ELSE 16 END
        + CASE
            WHEN origin IS NOT NULL AND p.location IS NOT NULL
              THEN 24 * exp(-st_distance(origin, p.location) / radius_m)
            WHEN nullif(trim(p.location_name), '') IS NOT NULL
              AND lower(trim(p.location_name)) = lower(trim(v.city))
              THEN 10
            ELSE 0
          END
        + 24 * exp(-greatest(0, extract(epoch FROM now() - p.created_at))::float8 / 172800)
        + least(14, 4 * ln(1.0 + l.nlikes + 2.0 * c.ncomments)) AS base
    FROM candidate_ids ci
    JOIN public.posts p ON p.id = ci.id
    JOIN public.profiles v ON v.id = viewer
    LEFT JOIN interests i ON i.activity_id = p.activity_id
    LEFT JOIN affinity af ON af.activity_id = p.activity_id
    LEFT JOIN following f ON f.following_id = p.user_id
    CROSS JOIN LATERAL (
      SELECT count(*)::integer AS nlikes, coalesce(bool_or(pl.user_id = viewer), false) AS liked
      FROM public.post_likes pl
      WHERE pl.post_id = p.id
    ) l
    CROSS JOIN LATERAL (
      SELECT count(*)::integer AS ncomments
      FROM public.post_comments pc
      WHERE pc.post_id = p.id
    ) c
  ),
  diversified AS (
    SELECT
      s.*,
      s.base - least(24, (row_number() OVER (PARTITION BY s.user_id ORDER BY s.base DESC, s.created_at DESC, s.id DESC) - 1) * 8) AS score
    FROM scored s
  ),
  ranked_page AS (
    SELECT d.id, d.score, d.nlikes, d.ncomments, d.liked
    FROM diversified d
    ORDER BY d.score DESC, d.created_at DESC, d.id DESC
    LIMIT page_size OFFSET skip_count
  )
  SELECT
    p.id,
    p.user_id,
    p.text,
    p.activity_id,
    p.outing_id,
    p.media_url,
    p.media_kind,
    p.location_name,
    p.location,
    p.created_at,
    pr.name,
    pr.avatar_url,
    rp.score,
    rp.nlikes,
    rp.ncomments,
    rp.liked
  FROM ranked_page rp
  JOIN public.posts p ON p.id = rp.id
  JOIN public.profiles pr ON pr.id = p.user_id
  ORDER BY rp.score DESC, p.created_at DESC, p.id DESC;

  GET DIAGNOSTICS v_ranked_count = ROW_COUNT;
  IF v_ranked_count >= page_size THEN
    RETURN;
  END IF;

  -- Only scan chronological tail when the ranked candidate pool didn't fill the page.
  RETURN QUERY
  WITH affinity AS (
    SELECT a.activity_id, outing_access_private.decayed_affinity(a.points, a.updated_at) / 16 AS weight
    FROM outing_access_private.activity_affinity a
    WHERE a.owner_id = viewer AND a.updated_at > now() - interval '90 days'
  ),
  interests AS (
    SELECT ua.activity_id
    FROM public.user_activities ua
    WHERE ua.user_id = viewer
  ),
  preferred AS (
    SELECT a.activity_id, max(a.priority) AS priority
    FROM (
      SELECT af.activity_id, af.weight AS priority FROM affinity af WHERE af.weight > 0
      UNION ALL
      SELECT i.activity_id, 0.35 FROM interests i
    ) a
    GROUP BY a.activity_id
    ORDER BY priority DESC, a.activity_id
    LIMIT 12
  ),
  following AS (
    SELECT f.following_id
    FROM public.follows f
    WHERE f.follower_id = viewer AND f.status = 'accepted'
  ),
  eligible AS NOT MATERIALIZED (
    SELECT p.*
    FROM public.posts p
    WHERE (
      p.user_id = viewer
      OR (
        NOT EXISTS (SELECT 1 FROM public.user_settings s WHERE s.user_id = p.user_id AND s.profile_private)
        AND NOT EXISTS (
          SELECT 1 FROM public.blocks b
          WHERE (b.blocker_id, b.blocked_id) IN ((viewer, p.user_id), (p.user_id, viewer))
        )
      )
    )
    AND (
      p.outing_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.outings o
        WHERE o.id = p.outing_id
          AND NOT EXISTS (
            SELECT 1 FROM public.blocks b
            WHERE (b.blocker_id, b.blocked_id) IN ((viewer, o.host_id), (o.host_id, viewer))
          )
          AND (
            NOT coalesce(o.is_private, false)
            OR o.host_id = viewer
            OR EXISTS (
              SELECT 1 FROM public.outing_attendees a
              WHERE a.outing_id = o.id AND a.user_id = viewer
                AND a.status IN ('invited', 'going', 'attended', 'missed')
            )
          )
      )
    )
  ),
  candidate_ids AS MATERIALIZED (
    (SELECT e.id FROM eligible e ORDER BY e.created_at DESC, e.id DESC LIMIT 160)
    UNION
    (SELECT e.id FROM eligible e WHERE origin IS NOT NULL AND st_dwithin(e.location, origin, radius_m)
       ORDER BY e.created_at DESC, e.id DESC LIMIT 60)
    UNION
    SELECT pick.id FROM preferred pr CROSS JOIN LATERAL (
      SELECT e.id FROM eligible e WHERE e.activity_id = pr.activity_id ORDER BY e.created_at DESC, e.id DESC LIMIT 12
    ) pick
    UNION
    (SELECT e.id FROM eligible e JOIN following f ON f.following_id = e.user_id ORDER BY e.created_at DESC, e.id DESC LIMIT 60)
  ),
  tail AS (
    SELECT e.id
    FROM eligible e
    WHERE NOT EXISTS (SELECT 1 FROM candidate_ids ci WHERE ci.id = e.id)
    ORDER BY e.created_at DESC, e.id DESC
    LIMIT (page_size - v_ranked_count)
    OFFSET (SELECT greatest(0, skip_count - count(*)) FROM candidate_ids)
  )
  SELECT
    p.id,
    p.user_id,
    p.text,
    p.activity_id,
    p.outing_id,
    p.media_url,
    p.media_kind,
    p.location_name,
    p.location,
    p.created_at,
    pr.name,
    pr.avatar_url,
    0::float8,
    l.nlikes,
    c.ncomments,
    l.liked
  FROM tail t
  JOIN public.posts p ON p.id = t.id
  JOIN public.profiles pr ON pr.id = p.user_id
  CROSS JOIN LATERAL (
    SELECT count(*)::integer AS nlikes, coalesce(bool_or(pl.user_id = viewer), false) AS liked
    FROM public.post_likes pl
    WHERE pl.post_id = p.id
  ) l
  CROSS JOIN LATERAL (
    SELECT count(*)::integer AS ncomments
    FROM public.post_comments pc
    WHERE pc.post_id = p.id
  ) c
  ORDER BY p.created_at DESC, p.id DESC;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. P0: search_users_v1 & P2: get_user_profile_public_v1
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.search_users_v1(
  p_query TEXT,
  p_limit INTEGER DEFAULT 20
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  username TEXT,
  city TEXT,
  bio TEXT,
  avatar_url TEXT,
  activities TEXT[]
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_q TEXT;
  v_lim INTEGER;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  v_q := trim(COALESCE(p_query, ''));
  IF v_q = '' THEN
    RETURN;
  END IF;

  v_lim := GREATEST(1, LEAST(COALESCE(p_limit, 20), 50));

  RETURN QUERY
  WITH matched AS (
    SELECT
      p.id,
      COALESCE(
        NULLIF(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
        p.name,
        p.username,
        'Member'
      ) AS name,
      p.username,
      p.city,
      p.bio,
      p.avatar_url,
      p.updated_at
    FROM public.profiles p
    WHERE (
      p.id = v_uid
      OR (
        NOT EXISTS (SELECT 1 FROM public.user_settings s WHERE s.user_id = p.id AND s.profile_private)
        AND NOT EXISTS (
          SELECT 1 FROM public.blocks b
          WHERE (b.blocker_id, b.blocked_id) IN ((v_uid, p.id), (p.id, v_uid))
        )
      )
    )
    AND lower(
      coalesce(p.name, '') || ' ' ||
      coalesce(p.username, '') || ' ' ||
      coalesce(p.city, '') || ' ' ||
      coalesce(p.first_name, '') || ' ' ||
      coalesce(p.last_name, '')
    ) ILIKE ('%' || v_q || '%')
    AND (
      COALESCE(p.name, '') ILIKE ('%' || v_q || '%')
      OR COALESCE(p.username, '') ILIKE ('%' || v_q || '%')
      OR COALESCE(p.city, '') ILIKE ('%' || v_q || '%')
      OR COALESCE(p.first_name, '') ILIKE ('%' || v_q || '%')
      OR COALESCE(p.last_name, '') ILIKE ('%' || v_q || '%')
      OR concat_ws(' ', COALESCE(p.first_name, ''), COALESCE(p.last_name, '')) ILIKE ('%' || v_q || '%')
    )
    ORDER BY
      CASE WHEN p.id = v_uid THEN 0 ELSE 1 END,
      CASE
        WHEN COALESCE(p.username, '') ILIKE (v_q || '%') THEN 0
        WHEN COALESCE(p.name, '') ILIKE (v_q || '%') THEN 1
        ELSE 2
      END,
      p.updated_at DESC NULLS LAST
    LIMIT v_lim
  )
  SELECT
    m.id,
    m.name,
    m.username,
    m.city,
    m.bio,
    m.avatar_url,
    COALESCE(
      ARRAY(SELECT DISTINCT ua.activity_id FROM public.user_activities ua WHERE ua.user_id = m.id),
      ARRAY[]::TEXT[]
    ) AS activities
  FROM matched m;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_user_profile_public_v1(
  p_user_id UUID
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  username TEXT,
  city TEXT,
  bio TEXT,
  avatar_url TEXT,
  activities TEXT[]
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_uid UUID;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    COALESCE(
      NULLIF(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
      p.name,
      p.username,
      'Member'
    ) AS name,
    p.username,
    p.city,
    p.bio,
    p.avatar_url,
    COALESCE(
      ARRAY(SELECT DISTINCT ua.activity_id FROM public.user_activities ua WHERE ua.user_id = p.id),
      ARRAY[]::TEXT[]
    ) AS activities
  FROM public.profiles p
  WHERE p.id = p_user_id
    AND (
      p.id = v_uid
      OR (
        NOT EXISTS (SELECT 1 FROM public.user_settings s WHERE s.user_id = p.id AND s.profile_private)
        AND NOT EXISTS (
          SELECT 1 FROM public.blocks b
          WHERE (b.blocker_id, b.blocked_id) IN ((v_uid, p.id), (p.id, v_uid))
        )
      )
    )
  LIMIT 1;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. P0: search_outings_v1
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.search_outings_v1(
  p_query text,
  p_activity text,
  p_after timestamptz DEFAULT NULL,
  p_after_id bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public, pg_temp
AS $$
DECLARE
  viewer uuid := auth.uid();
  term text := lower(trim(coalesce(p_query, '')));
  v_words text[];
  origin geography;
  cards jsonb;
BEGIN
  IF viewer IS NULL THEN RAISE insufficient_privilege; END IF;
  IF (p_after IS NULL) <> (p_after_id IS NULL) OR p_after_id <= 0 OR length(term) > 100 THEN
    RAISE EXCEPTION 'Invalid search parameters' USING ERRCODE = '22023';
  END IF;
  IF p_activity IS NULL AND length(term) < 2 THEN RETURN '[]'::jsonb; END IF;

  IF term <> '' THEN
    v_words := regexp_split_to_array(term, '[[:space:]]+');
  END IF;

  SELECT st_setsrid(st_makepoint(round(st_x(p.location::geometry)::numeric, 1)::float8,
    round(st_y(p.location::geometry)::numeric, 1)::float8), 4326)::geography INTO origin
    FROM public.profiles p WHERE p.id = viewer AND p.location IS NOT NULL;

  WITH page AS MATERIALIZED (
    SELECT
      o.id, o.title, o.activity_id, a.label AS activity_label, o.start_time, o.location_name,
      o.host_id, o.group_id, o.join_mode, o.is_private, o.description, o.max_attendees, o.created_at,
      st_y(o.location::geometry) AS venue_latitude, st_x(o.location::geometry) AS venue_longitude,
      m.status AS viewer_status
    FROM public.outings o
    LEFT JOIN public.activities a ON a.id = o.activity_id
    LEFT JOIN public.outing_attendees m ON m.outing_id = o.id AND m.user_id = viewer
    WHERE o.status = 'upcoming' AND o.start_time >= now()
      AND (p_after IS NULL OR (o.start_time, o.id) > (p_after, p_after_id))
      AND (p_activity IS NULL OR o.activity_id = p_activity)
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker_id, b.blocked_id) IN ((viewer, o.host_id), (o.host_id, viewer))
      )
      AND (
        o.host_id = viewer
        OR m.status IN ('invited', 'going', 'attended', 'missed')
        OR (
          o.is_private IS FALSE
          AND (m.status = 'pending' OR origin IS NULL OR o.location IS NULL OR st_dwithin(o.location, origin, 110000))
        )
      )
      AND (
        v_words IS NULL
        OR NOT EXISTS (
          SELECT 1 FROM unnest(v_words) AS w(word)
          WHERE strpos(lower(concat_ws(' ', o.title, o.location_name, a.label, a.category)), w.word) = 0
        )
      )
    ORDER BY o.start_time, o.id
    LIMIT 25
  ),
  counts AS (
    SELECT oa.outing_id, count(*)::bigint AS attendance_count
    FROM public.outing_attendees oa
    WHERE oa.outing_id IN (SELECT p.id FROM page p)
      AND oa.status IN ('going', 'attended')
    GROUP BY oa.outing_id
  )
  SELECT coalesce(
    jsonb_agg(
      to_jsonb(p) || jsonb_build_object(
        'host_name', h.name,
        'attendance_count', coalesce(c.attendance_count, 0)
      )
      ORDER BY p.start_time, p.id
    ),
    '[]'::jsonb
  )
  INTO cards
  FROM page p
  LEFT JOIN public.profiles h ON h.id = p.host_id
  LEFT JOIN counts c ON c.outing_id = p.id;

  RETURN cards;
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. P1: get_messages_for_conversations_v3 & chat_decrypt_text_v1
-- ---------------------------------------------------------------------------
ALTER FUNCTION public.chat_decrypt_text_v1(text) STABLE;

CREATE OR REPLACE FUNCTION public.get_messages_for_conversations_v3(
  p_conversation_ids BIGINT[],
  p_updated_after TIMESTAMPTZ DEFAULT NULL,
  p_limit INTEGER DEFAULT 2000
)
RETURNS TABLE (
  id BIGINT,
  conversation_id BIGINT,
  sender_id UUID,
  text TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  parent_id BIGINT,
  attachments JSONB,
  reactions JSONB,
  is_edited BOOLEAN,
  is_deleted BOOLEAN,
  client_request_id UUID
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  WITH authorized_convs AS (
    SELECT cp.conversation_id
    FROM public.conversation_participants cp
    WHERE cp.user_id = (SELECT auth.uid())
      AND cp.conversation_id = ANY (p_conversation_ids)
  ),
  page AS (
    SELECT
      m.id,
      m.conversation_id,
      m.sender_id,
      m.text,
      m.created_at,
      m.updated_at,
      m.parent_id,
      m.attachments,
      m.reactions,
      m.is_edited,
      m.is_deleted,
      m.client_request_id
    FROM public.messages m
    JOIN authorized_convs ac ON ac.conversation_id = m.conversation_id
    WHERE (p_updated_after IS NULL OR m.updated_at > p_updated_after)
    ORDER BY m.updated_at ASC, m.id ASC
    LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 2000), 5000))
  )
  SELECT
    p.id,
    p.conversation_id,
    p.sender_id,
    public.chat_decrypt_text_v1(p.text) AS text,
    p.created_at,
    p.updated_at,
    p.parent_id,
    p.attachments,
    p.reactions,
    p.is_edited,
    p.is_deleted,
    p.client_request_id
  FROM page p
  ORDER BY p.updated_at ASC, p.id ASC;
$$;

-- ---------------------------------------------------------------------------
-- 7. P1: get_day_outings_v1, get_public_outings_v2, outing_discovery_private.candidates
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_day_outings_v1(
  p_start timestamptz,
  p_end timestamptz,
  p_after timestamptz DEFAULT NULL,
  p_after_id bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public, pg_temp
AS $$
DECLARE
  viewer uuid := auth.uid();
  origin geography;
  cards jsonb;
BEGIN
  IF viewer IS NULL THEN RAISE insufficient_privilege; END IF;
  IF p_start IS NULL OR p_end IS NULL OR NOT isfinite(p_start) OR NOT isfinite(p_end)
     OR p_end <= p_start OR p_end - p_start > interval '26 hours'
     OR (p_after IS NULL) <> (p_after_id IS NULL)
     OR p_after_id <= 0 OR p_after < p_start OR p_after >= p_end THEN
    RAISE EXCEPTION 'Invalid day or cursor' USING ERRCODE = '22023';
  END IF;

  SELECT st_setsrid(st_makepoint(round(st_x(p.location::geometry)::numeric, 1)::float8,
    round(st_y(p.location::geometry)::numeric, 1)::float8), 4326)::geography INTO origin
    FROM public.profiles p WHERE p.id = viewer AND p.location IS NOT NULL;

  WITH page AS MATERIALIZED (
    SELECT
      o.id, o.start_time, o.host_id, o.title, o.group_id, o.activity_id, o.join_mode,
      o.is_private, o.location_name, o.description, o.max_attendees, a.status AS viewer_status
    FROM public.outings o
    LEFT JOIN public.outing_attendees a ON a.outing_id = o.id AND a.user_id = viewer
    WHERE o.status = 'upcoming' AND o.start_time >= greatest(now(), p_start) AND o.start_time < p_end
      AND (p_after IS NULL OR (o.start_time, o.id) > (p_after, p_after_id))
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker_id, b.blocked_id) IN ((viewer, o.host_id), (o.host_id, viewer))
      )
      AND (
        o.host_id = viewer
        OR a.status IN ('invited', 'going', 'attended', 'missed')
        OR (o.is_private IS FALSE AND (a.status = 'pending' OR origin IS NULL OR o.location IS NULL
          OR st_dwithin(o.location, origin, 110000)))
      )
    ORDER BY o.start_time, o.id
    LIMIT 25
  ),
  counts AS (
    SELECT oa.outing_id, count(*)::bigint AS attendance_count
    FROM public.outing_attendees oa
    WHERE oa.outing_id IN (SELECT p.id FROM page p)
      AND oa.status IN ('going', 'attended')
    GROUP BY oa.outing_id
  )
  SELECT coalesce(
    jsonb_agg(
      to_jsonb(p) || jsonb_build_object(
        'host_name', h.name,
        'attendance_count', coalesce(c.attendance_count, 0)
      )
      ORDER BY p.start_time, p.id
    ),
    '[]'::jsonb
  )
  INTO cards
  FROM page p
  LEFT JOIN public.profiles h ON h.id = p.host_id
  LEFT JOIN counts c ON c.outing_id = p.id;

  RETURN cards;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_public_outings_v2(
  p_limit INTEGER DEFAULT 200
)
RETURNS TABLE (
  id BIGINT,
  title TEXT,
  activity_id TEXT,
  group_id BIGINT,
  start_time TIMESTAMPTZ,
  max_attendees INTEGER,
  location_name TEXT,
  join_mode TEXT,
  is_private BOOLEAN,
  description TEXT,
  host_id UUID,
  created_at TIMESTAMPTZ,
  attendance_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  WITH page AS MATERIALIZED (
    SELECT
      o.id,
      o.title,
      o.activity_id,
      o.group_id,
      o.start_time,
      o.max_attendees,
      o.location_name,
      o.join_mode,
      COALESCE(o.is_private, false) AS is_private,
      o.description,
      o.host_id,
      o.created_at
    FROM public.outings o
    WHERE
      (SELECT auth.uid()) IS NOT NULL
      AND (
        COALESCE(o.is_private, false) = false
        OR o.host_id = (SELECT auth.uid())
        OR EXISTS (
          SELECT 1
          FROM public.outing_attendees oa
          WHERE oa.outing_id = o.id
            AND oa.user_id = (SELECT auth.uid())
            AND oa.status IN ('going', 'attended', 'invited')
        )
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker_id, b.blocked_id) IN (((SELECT auth.uid()), o.host_id), (o.host_id, (SELECT auth.uid())))
      )
      AND o.status = 'upcoming' AND o.start_time >= now()
    ORDER BY o.start_time ASC, o.id ASC
    LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 200), 500))
  ),
  counts AS (
    SELECT a.outing_id, count(*)::bigint AS attendance_count
    FROM public.outing_attendees a
    WHERE a.outing_id IN (SELECT p.id FROM page p)
      AND a.status IN ('going', 'attended')
    GROUP BY a.outing_id
  )
  SELECT
    p.id,
    p.title,
    p.activity_id,
    p.group_id,
    p.start_time,
    p.max_attendees,
    p.location_name,
    p.join_mode,
    p.is_private,
    p.description,
    p.host_id,
    p.created_at,
    coalesce(c.attendance_count, 0)::bigint AS attendance_count
  FROM page p
  LEFT JOIN counts c ON c.outing_id = p.id
  ORDER BY p.start_time ASC, p.id ASC;
$$;

CREATE OR REPLACE FUNCTION outing_discovery_private.candidates(
  p_origin public.geography,
  p_after timestamptz,
  p_after_id bigint,
  p_viewer uuid,
  p_take integer
)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = pg_catalog, extensions, public, pg_temp
AS $$
  WITH page AS MATERIALIZED (
    SELECT o.id
    FROM public.outings o
    WHERE o.status = 'upcoming' AND o.start_time >= now() AND o.is_private IS FALSE
      AND (p_after IS NULL OR (o.start_time, o.id) > (p_after, p_after_id))
      AND (p_origin IS NULL OR o.location IS NULL OR st_dwithin(o.location, p_origin, 110000))
      AND (p_viewer IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker_id, b.blocked_id) IN ((p_viewer, o.host_id), (o.host_id, p_viewer))
      ))
    ORDER BY o.start_time, o.id
    LIMIT p_take
  ),
  counts AS (
    SELECT a.outing_id, count(*)::bigint AS n
    FROM public.outing_attendees a
    WHERE a.outing_id IN (SELECT p.id FROM page p)
      AND a.status IN ('going', 'attended')
    GROUP BY a.outing_id
  )
  SELECT coalesce(
    jsonb_agg(jsonb_build_object('id', p.id, 'n', coalesce(c.n, 0))),
    '[]'::jsonb
  )
  FROM page p
  LEFT JOIN counts c ON c.outing_id = p.id;
$$;

-- ---------------------------------------------------------------------------
-- 8. P2: get_nearby_outings & get_bootstrap_state_v1 & search_path cleanup
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_nearby_outings(
  lat float,
  lng float,
  radius_m float DEFAULT 10000
)
RETURNS SETOF public.outings
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, extensions, public, pg_temp
AS $$
  SELECT o.*
  FROM (SELECT st_setsrid(st_makepoint(lng, lat), 4326)::public.geography AS origin) pt
  CROSS JOIN public.outings o
  WHERE (SELECT auth.uid()) IS NOT NULL
    AND o.status = 'upcoming'
    AND o.start_time >= now()
    AND (
      NOT coalesce(o.is_private, false)
      OR o.host_id = (SELECT auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.outing_attendees a
        WHERE a.outing_id = o.id AND a.user_id = (SELECT auth.uid())
          AND a.status::text IN ('going', 'attended', 'invited')
      )
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.blocks b
      WHERE (b.blocker_id, b.blocked_id) IN (((SELECT auth.uid()), o.host_id), (o.host_id, (SELECT auth.uid())))
    )
    AND st_dwithin(o.location, pt.origin, least(greatest(radius_m, 0), 100000))
  ORDER BY o.location <-> pt.origin, o.id
  LIMIT 200;
$$;

CREATE OR REPLACE FUNCTION public.get_bootstrap_state_v1()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_result JSONB;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  WITH
  memberships_cte AS MATERIALIZED (
    SELECT gm.group_id, gm.user_id
    FROM public.group_members gm
    WHERE gm.user_id = v_uid
  ),
  attendance_cte AS MATERIALIZED (
    SELECT oa.outing_id, oa.status, oa.user_id
    FROM public.outing_attendees oa
    WHERE oa.user_id = v_uid
  ),
  group_ids AS (
    SELECT id FROM public.groups WHERE host_id = v_uid
    UNION
    SELECT group_id FROM memberships_cte
  ),
  groups_cte AS (
    SELECT
      g.id,
      g.name,
      g.activity_id,
      g.host_id,
      hp.name AS host_name,
      g.is_private,
      g.description,
      g.created_at
    FROM public.groups g
    LEFT JOIN public.profiles hp ON hp.id = g.host_id
    JOIN group_ids ids ON ids.id = g.id
    ORDER BY g.created_at DESC
  ),
  eligible_outings AS MATERIALIZED (
    SELECT
      o.id,
      o.title,
      o.activity_id,
      o.group_id,
      o.start_time,
      o.max_attendees,
      o.is_private,
      o.location_name,
      st_y(o.location::geometry) AS venue_latitude,
      st_x(o.location::geometry) AS venue_longitude,
      o.join_mode,
      o.description,
      o.host_id,
      o.created_at
    FROM public.outings o
    LEFT JOIN attendance_cte a ON a.outing_id = o.id
    WHERE (
      o.host_id = v_uid
      OR (a.outing_id IS NOT NULL AND (o.is_private IS FALSE OR a.status IN ('going', 'attended', 'invited', 'pending')))
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.blocks b
      WHERE (b.blocker_id, b.blocked_id) IN ((v_uid, o.host_id), (o.host_id, v_uid))
    )
  ),
  outing_counts AS (
    SELECT oa.outing_id, count(*)::bigint AS attendance_count
    FROM public.outing_attendees oa
    WHERE oa.outing_id IN (SELECT eo.id FROM eligible_outings eo)
      AND oa.status IN ('going', 'attended')
    GROUP BY oa.outing_id
  ),
  outings_cte AS (
    SELECT
      eo.id,
      eo.title,
      eo.activity_id,
      eo.group_id,
      eo.start_time,
      eo.max_attendees,
      eo.is_private,
      coalesce(oc.attendance_count, 0) AS attendance_count,
      eo.location_name,
      eo.venue_latitude,
      eo.venue_longitude,
      eo.join_mode,
      eo.description,
      eo.host_id,
      eo.created_at
    FROM eligible_outings eo
    LEFT JOIN outing_counts oc ON oc.outing_id = eo.id
    ORDER BY eo.created_at DESC
  )
  SELECT public.get_my_onboarding_state_v1() || jsonb_build_object(
    'groups', COALESCE((SELECT jsonb_agg(to_jsonb(groups_cte)) FROM groups_cte), '[]'::jsonb),
    'memberships', COALESCE((SELECT jsonb_agg(to_jsonb(memberships_cte)) FROM memberships_cte), '[]'::jsonb),
    'outings', COALESCE((SELECT jsonb_agg(to_jsonb(outings_cte)) FROM outings_cte), '[]'::jsonb),
    'attendance', COALESCE((SELECT jsonb_agg(to_jsonb(attendance_cte)) FROM attendance_cte), '[]'::jsonb)
  )
  INTO v_result;

  RETURN v_result;
END;
$$;

ALTER FUNCTION outing_chat_private.send_chat_message_v3(bigint, text, uuid, bigint, jsonb)
  SET search_path = pg_catalog, public, pg_temp;

ALTER FUNCTION public.get_post_comments_v1(bigint, integer, integer)
  SET search_path = pg_catalog, public, pg_temp;

NOTIFY pgrst, 'reload schema';
