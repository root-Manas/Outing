CREATE OR REPLACE FUNCTION outing_ops_private.queue(p_state text,p_before bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM outing_ops_private.require_staff();
  RETURN (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.id DESC),'[]'::jsonb)
    FROM (SELECT id, kind, account_deletion,
        CASE WHEN account_deletion THEN 'Account deletion' ELSE category END AS category, created_at
      FROM outing_ops_private.reports WHERE state=p_state AND (p_before IS NULL OR id<p_before)
      ORDER BY id DESC LIMIT 30) q);
END $$;

CREATE OR REPLACE FUNCTION outing_ops_private.detail(p_id bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM outing_ops_private.require_staff();
  RETURN (SELECT (to_jsonb(r)-'request_id') || jsonb_build_object(
      'reporter_name',coalesce(p.username,p.name),
      'history',coalesce((SELECT jsonb_agg(to_jsonb(d)-'report_id' ORDER BY revision)
        FROM outing_ops_private.decisions d WHERE report_id=r.id),'[]'::jsonb))
    || CASE WHEN r.account_deletion THEN jsonb_build_object(
      'category','Account deletion',
      'details',concat_ws(E'\n\n',r.details,
        CASE WHEN r.reporter IS NULL THEN 'The Auth account has been removed. Record the outcome in the decision history.'
          ELSE 'Move to In review and verify the reporter UUID. Have an authorized account administrator complete the deletion for that UUID. Record the outcome before marking this request resolved.' END))
      ELSE '{}'::jsonb END
    FROM outing_ops_private.reports r LEFT JOIN public.profiles p ON p.id=r.reporter WHERE r.id=p_id);
END $$;

CREATE OR REPLACE FUNCTION outing_ops_private.decide(p_id bigint,p_revision integer,p_state text,p_note text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE next_revision integer; pending_deletion boolean;
BEGIN
  PERFORM outing_ops_private.require_staff();
  p_note := btrim(coalesce(p_note,''));
  IF p_state IS NULL OR p_state NOT IN ('open','in_review','resolved','dismissed') OR length(p_note) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Choose a status and provide a decision note';
  END IF;
  UPDATE outing_ops_private.reports SET state=p_state,revision=revision+1
    WHERE id=p_id AND revision=p_revision AND state<>p_state
    RETURNING revision,account_deletion AND reporter IS NOT NULL INTO next_revision,pending_deletion;
  IF NOT FOUND THEN RAISE EXCEPTION 'Report changed. Refresh and try again.'; END IF;
  IF pending_deletion AND p_state='resolved' THEN
    RAISE EXCEPTION 'Complete the account deletion before resolving this request';
  END IF;
  INSERT INTO outing_ops_private.decisions(report_id,revision,actor,state,note) VALUES(p_id,next_revision,auth.uid(),p_state,p_note);
END $$;
