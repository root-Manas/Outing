CREATE FUNCTION public.discover_people_v1(p_query text DEFAULT '')
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  viewer uuid := auth.uid();
  term text := lower(left(trim(coalesce(p_query,'')),100));
  people jsonb;
BEGIN
  IF viewer IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
  IF length(term)=1 THEN
    RETURN jsonb_build_object('search_required', true, 'people', '[]'::jsonb);
  END IF;
  IF term='' AND EXISTS (
    SELECT FROM public.profiles p
    WHERE NOT EXISTS (SELECT FROM public.user_settings s WHERE s.user_id=p.id AND s.profile_private)
    LIMIT 1 OFFSET 500
  ) THEN RETURN jsonb_build_object('search_required',true,'people','[]'::jsonb); END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(r) - 'rank' - 'updated_at' ORDER BY r.rank DESC,r.updated_at DESC NULLS LAST,r.id),'[]'::jsonb)
  INTO people
  FROM (
    SELECT p.id,n.name,p.username,p.city,p.avatar_url,p.updated_at,
      CASE WHEN term<>'' THEN
        CASE WHEN lower(p.username)=term OR lower(n.name)=term THEN 3
             WHEN starts_with(lower(n.name),term) OR starts_with(lower(p.username),term) THEN 2 ELSE 1 END
      ELSE
        (CASE WHEN nullif(lower(trim(p.city)),'')=lower(trim(me.city)) THEN 2 ELSE 0 END)
        + CASE WHEN EXISTS (SELECT FROM public.user_activities a JOIN public.user_activities b USING(activity_id)
            WHERE a.user_id=p.id AND b.user_id=viewer) THEN 1 ELSE 0 END
      END AS rank
    FROM public.profiles p
    LEFT JOIN public.profiles me ON me.id=viewer
    CROSS JOIN LATERAL (SELECT coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),
      nullif(trim(p.name),''), nullif(trim(p.username),'')) AS name) n
    WHERE p.id<>viewer AND n.name IS NOT NULL
      AND NOT EXISTS (SELECT FROM public.user_settings s WHERE s.user_id=p.id AND s.profile_private)
      AND NOT EXISTS (SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id) IN ((viewer,p.id),(p.id,viewer)))
      AND (term='' OR (
        lower(coalesce(p.name,'')||' '||coalesce(p.username,'')||' '||coalesce(p.city,'')||' '||
          coalesce(p.first_name,'')||' '||coalesce(p.last_name,'')) LIKE ('%'||term||'%') ESCAPE ''
        AND (strpos(lower(n.name),term)>0 OR strpos(lower(p.username),term)>0)
      ))
    ORDER BY rank DESC,p.updated_at DESC NULLS LAST,p.id LIMIT 25
  ) r;
  RETURN jsonb_build_object('search_required',false,'people',people);
END;
$$;
REVOKE ALL ON FUNCTION public.discover_people_v1(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.discover_people_v1(text) TO authenticated;
NOTIFY pgrst,'reload schema';
