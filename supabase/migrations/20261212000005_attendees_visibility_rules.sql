CREATE OR REPLACE FUNCTION outing_access_private.can_read_roster(p_outing bigint) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.outings o
    WHERE o.id = p_outing
      AND (
        o.host_id = (SELECT auth.uid())
        OR (
          outing_access_private.outing_host_available(o.host_id)
          AND (
            (o.is_private IS FALSE AND o.join_mode = 'instant')
            OR EXISTS (
              SELECT 1 FROM public.outing_attendees a
              WHERE a.outing_id = o.id
                AND a.user_id = (SELECT auth.uid())
                AND a.status IN ('going', 'attended')
            )
          )
        )
      )
  );
$$;

NOTIFY pgrst, 'reload schema';
