-- The daily set survives eviction of an affinity row and is erased on opt-out.
ALTER TABLE outing_access_private.recommendation_members
  ADD COLUMN view_day date,
  ADD COLUMN viewed_activities text[] NOT NULL DEFAULT '{}' CHECK (cardinality(viewed_activities)<=64);

CREATE FUNCTION public.record_outing_interest_v1(p_owner uuid,p_outing bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  today date := (now() AT TIME ZONE 'UTC')::date;
  seen text[];
  activity text;
BEGIN
  IF auth.uid() IS NULL OR p_owner IS DISTINCT FROM auth.uid() THEN RAISE insufficient_privilege; END IF;
  SELECT CASE WHEN view_day=today THEN viewed_activities ELSE '{}'::text[] END INTO seen
    FROM outing_access_private.recommendation_members WHERE owner_id=p_owner FOR UPDATE;
  IF NOT FOUND OR cardinality(seen)>=64 THEN RETURN; END IF;
  SELECT activity_id INTO activity FROM public.outings WHERE id=p_outing AND host_id<>p_owner
    AND status='upcoming' AND start_time>now() AND public.can_open_shared_outing_v1(id);
  IF activity IS NULL OR activity=ANY(seen) THEN RETURN; END IF;
  PERFORM outing_access_private.adjust_affinity(p_owner,activity,0.5);
  UPDATE outing_access_private.recommendation_members SET view_day=today,viewed_activities=array_append(seen,activity)
    WHERE owner_id=p_owner;
END;
$$;
REVOKE ALL ON FUNCTION public.record_outing_interest_v1(uuid,bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_outing_interest_v1(uuid,bigint) TO authenticated;

CREATE INDEX recommendation_view_day_idx ON outing_access_private.recommendation_members(view_day) WHERE view_day IS NOT NULL;
SELECT cron.schedule('outing-expire-recommendation-weights','17 3 * * *',$job$
  WITH expired AS (
    UPDATE outing_access_private.recommendation_members SET view_day=NULL,viewed_activities='{}'
      WHERE view_day<(now() AT TIME ZONE 'UTC')::date
  )
  DELETE FROM outing_access_private.activity_affinity WHERE updated_at<=now()-interval '90 days';
$job$);
