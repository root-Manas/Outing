-- Each opted-in member has at most 64 decaying activity totals. No event log.
CREATE TABLE outing_access_private.recommendation_members (
  owner_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE
);
CREATE TABLE outing_access_private.activity_affinity (
  owner_id uuid NOT NULL REFERENCES outing_access_private.recommendation_members ON DELETE CASCADE,
  activity_id text NOT NULL REFERENCES public.activities ON DELETE CASCADE,
  points float8 NOT NULL CHECK (points BETWEEN -16 AND 16),
  updated_at timestamptz NOT NULL,
  last_share_day date,
  PRIMARY KEY(owner_id,activity_id)
);
ALTER TABLE outing_access_private.recommendation_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE outing_access_private.activity_affinity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON outing_access_private.recommendation_members,outing_access_private.activity_affinity FROM PUBLIC,anon,authenticated;
CREATE INDEX activity_affinity_expiry_idx ON outing_access_private.activity_affinity(updated_at);

CREATE FUNCTION outing_access_private.decayed_affinity(p_points float8, p_updated timestamptz)
RETURNS float8 LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT CASE WHEN p_updated <= now()-interval '90 days' THEN 0
    ELSE p_points * power(0.5::float8,greatest(0,extract(epoch FROM now()-p_updated))::float8/1209600) END;
$$;
CREATE FUNCTION public.get_my_recommendations_v1() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT jsonb_build_object('enabled',EXISTS(SELECT FROM outing_access_private.recommendation_members WHERE owner_id=(SELECT auth.uid())),
    'weights',coalesce((SELECT jsonb_object_agg(a.activity_id,outing_access_private.decayed_affinity(a.points,a.updated_at)/16)
      FROM outing_access_private.activity_affinity a WHERE owner_id=(SELECT auth.uid()) AND a.updated_at>now()-interval '90 days'),'{}'::jsonb));
$$;
CREATE FUNCTION public.set_my_recommendations_v1(p_owner uuid,p_enabled boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF auth.uid() IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR p_enabled IS NULL THEN RAISE insufficient_privilege; END IF;
  IF p_enabled THEN
    INSERT INTO outing_access_private.recommendation_members VALUES(p_owner) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM outing_access_private.recommendation_members WHERE owner_id=p_owner;
  END IF;
END;
$$;

CREATE FUNCTION outing_access_private.adjust_affinity(p_owner uuid,p_activity text,p_delta float8,p_share boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE today_utc date := (now() AT TIME ZONE 'UTC')::date;
BEGIN
  IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR p_activity IS NULL OR p_delta=0 THEN RETURN; END IF;
  PERFORM FROM outing_access_private.recommendation_members WHERE owner_id=p_owner FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO outing_access_private.activity_affinity AS a(owner_id,activity_id,points,updated_at,last_share_day)
    VALUES(p_owner,p_activity,p_delta,now(),CASE WHEN p_share THEN today_utc END)
    ON CONFLICT(owner_id,activity_id) DO UPDATE SET
      points=greatest(-16,least(16,outing_access_private.decayed_affinity(a.points,a.updated_at)+p_delta)),
      updated_at=now(),last_share_day=coalesce(EXCLUDED.last_share_day,a.last_share_day)
    WHERE NOT p_share OR a.last_share_day IS DISTINCT FROM today_utc;
  IF NOT FOUND THEN RETURN; END IF;
  DELETE FROM outing_access_private.activity_affinity WHERE owner_id=p_owner AND activity_id IN (
    SELECT activity_id FROM outing_access_private.activity_affinity WHERE owner_id=p_owner
    ORDER BY updated_at DESC,(activity_id=p_activity) DESC,activity_id OFFSET 64);
END;
$$;

CREATE FUNCTION outing_access_private.learn_post_action() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid; target bigint; delta float8; activity text;
BEGIN
  IF TG_TABLE_NAME='saved_posts' THEN
    actor:=coalesce(NEW.owner_id,OLD.owner_id); delta:=4;
  ELSE
    actor:=coalesce(NEW.user_id,OLD.user_id); delta:=CASE WHEN TG_TABLE_NAME='post_likes' THEN 2 ELSE 3 END;
  END IF;
  IF actor IS DISTINCT FROM auth.uid() OR NOT EXISTS (SELECT FROM outing_access_private.recommendation_members WHERE owner_id=actor) THEN RETURN NULL; END IF;
  target:=coalesce(NEW.post_id,OLD.post_id);
  SELECT activity_id INTO activity FROM public.posts WHERE id=target AND user_id<>actor;
  PERFORM outing_access_private.adjust_affinity(actor,activity,CASE WHEN TG_OP='DELETE' THEN -delta ELSE delta END);
  RETURN NULL;
END;
$$;
CREATE TRIGGER learn_like AFTER INSERT OR DELETE ON public.post_likes FOR EACH ROW EXECUTE FUNCTION outing_access_private.learn_post_action();
CREATE TRIGGER learn_comment AFTER INSERT OR DELETE ON public.post_comments FOR EACH ROW EXECUTE FUNCTION outing_access_private.learn_post_action();
CREATE TRIGGER learn_save AFTER INSERT OR DELETE ON outing_access_private.saved_posts FOR EACH ROW EXECUTE FUNCTION outing_access_private.learn_post_action();

CREATE FUNCTION outing_access_private.learn_attendance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=coalesce(NEW.user_id,OLD.user_id); activity text; delta integer;
BEGIN
  IF actor IS DISTINCT FROM auth.uid() OR NOT EXISTS (SELECT FROM outing_access_private.recommendation_members WHERE owner_id=actor) THEN RETURN NULL; END IF;
  delta := (CASE WHEN NEW.status IN ('going','pending','attended','missed') THEN 6 ELSE 0 END)
         - (CASE WHEN OLD.status IN ('going','pending','attended','missed') THEN 6 ELSE 0 END);
  IF delta=0 THEN RETURN NULL; END IF;
  SELECT activity_id INTO activity FROM public.outings WHERE id=coalesce(NEW.outing_id,OLD.outing_id) AND host_id<>actor;
  PERFORM outing_access_private.adjust_affinity(actor,activity,delta);
  RETURN NULL;
END;
$$;
CREATE TRIGGER learn_seat AFTER INSERT OR UPDATE OF status OR DELETE ON public.outing_attendees FOR EACH ROW EXECUTE FUNCTION outing_access_private.learn_attendance();

CREATE FUNCTION public.record_recommendation_share_v1(p_owner uuid,p_kind text,p_id bigint,p_platform text,p_outcome text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE activity text;
BEGIN
  IF auth.uid() IS NULL OR p_owner IS DISTINCT FROM auth.uid() THEN RAISE insufficient_privilege; END IF;
  IF (p_platform,p_outcome) NOT IN (('ios','completed'),('android','sheet_opened'),('other','sheet_opened'))
     OR p_outcome IS NULL OR p_platform IS NULL THEN RAISE invalid_parameter_value; END IF;
  IF NOT EXISTS (SELECT FROM outing_access_private.recommendation_members WHERE owner_id=p_owner) THEN RETURN; END IF;
  IF p_kind='post' AND outing_access_private.can_open_post(p_id) THEN
    SELECT activity_id INTO activity FROM public.posts WHERE id=p_id;
  ELSIF p_kind='outing' AND public.can_open_shared_outing_v1(p_id) THEN
    SELECT activity_id INTO activity FROM public.outings WHERE id=p_id;
  END IF;
  PERFORM outing_access_private.adjust_affinity(p_owner,activity,CASE WHEN p_outcome='completed' THEN 3 ELSE 1 END,true);
END;
$$;
REVOKE ALL ON FUNCTION outing_access_private.decayed_affinity(float8,timestamptz),outing_access_private.learn_post_action(),
  outing_access_private.learn_attendance(),outing_access_private.adjust_affinity(uuid,text,float8,boolean) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.set_my_recommendations_v1(uuid,boolean),public.get_my_recommendations_v1(),public.record_recommendation_share_v1(uuid,text,bigint,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_my_recommendations_v1(uuid,boolean),public.get_my_recommendations_v1(),public.record_recommendation_share_v1(uuid,text,bigint,text,text) TO authenticated;
SELECT cron.schedule('outing-expire-recommendation-weights','17 3 * * *',
  $job$DELETE FROM outing_access_private.activity_affinity WHERE updated_at<=now()-interval '90 days'$job$);
