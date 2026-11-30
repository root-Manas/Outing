CREATE SCHEMA outing_ops_private;
REVOKE ALL ON SCHEMA outing_ops_private FROM PUBLIC, anon, authenticated;

CREATE TABLE outing_ops_private.staff (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE
);
CREATE TABLE outing_ops_private.reports (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reporter uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  request_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('issue','member','outing','post')),
  target text,
  target_label text,
  category text NOT NULL CHECK (category IN ('Safety concern','Spam or scam','Inappropriate content','App issue','Other')),
  details text NOT NULL CHECK (length(details) <= 2000),
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open','in_review','resolved','dismissed')),
  revision integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (reporter, request_id),
  CHECK ((target IS NULL) = (kind = 'issue'))
);
CREATE INDEX ON outing_ops_private.reports(state,id DESC);
CREATE INDEX ON outing_ops_private.reports(reporter,created_at DESC);
CREATE TABLE outing_ops_private.decisions (
  report_id bigint REFERENCES outing_ops_private.reports(id) ON DELETE CASCADE,
  revision integer NOT NULL,
  actor uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  state text NOT NULL,
  note text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (report_id, revision)
);
ALTER TABLE outing_ops_private.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE outing_ops_private.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE outing_ops_private.decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA outing_ops_private FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA outing_ops_private FROM PUBLIC, anon, authenticated;

CREATE FUNCTION outing_ops_private.submit(p_request uuid, p_kind text, p_target text, p_category text, p_details text)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  me uuid := auth.uid();
  existing outing_ops_private.reports;
  receipt bigint;
  subject_label text;
BEGIN
  IF me IS NULL THEN RAISE insufficient_privilege; END IF;
  p_details := btrim(coalesce(p_details,''));
  IF p_request IS NULL OR p_kind IS NULL OR p_kind NOT IN ('issue','member','outing','post')
    OR p_category IS NULL OR p_category NOT IN ('Safety concern','Spam or scam','Inappropriate content','App issue','Other')
    OR (p_kind='issue') IS DISTINCT FROM (p_category='App issue')
    OR (p_kind='issue') IS DISTINCT FROM (p_target IS NULL)
    OR length(p_details)>2000 OR (p_category IN ('App issue','Other') AND p_details='') THEN
    RAISE EXCEPTION 'Invalid report';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(me::text, 7121));
  SELECT * INTO existing FROM outing_ops_private.reports WHERE reporter=me AND request_id=p_request;
  IF FOUND THEN
    IF (existing.kind,existing.target,existing.category,existing.details) IS DISTINCT FROM
       (p_kind,p_target,p_category,p_details) THEN RAISE EXCEPTION 'Request already used'; END IF;
    RETURN existing.id;
  END IF;
  IF (SELECT count(*) FROM outing_ops_private.reports WHERE reporter=me AND created_at>now()-interval '1 hour')>=10 THEN
    RAISE EXCEPTION 'Hourly report limit reached';
  END IF;
  IF p_kind='outing' THEN
    IF NOT public.can_open_shared_outing_v1(p_target::bigint) THEN RAISE EXCEPTION 'Target unavailable'; END IF;
    SELECT left(title,200) INTO subject_label FROM public.outings WHERE id=p_target::bigint;
  ELSIF p_kind='post' THEN
    IF NOT outing_access_private.can_open_post(p_target::bigint) THEN RAISE EXCEPTION 'Target unavailable'; END IF;
    SELECT left(text,500) INTO subject_label FROM public.posts WHERE id=p_target::bigint;
  ELSIF p_kind='member' THEN
    SELECT left(coalesce(username,name),200) INTO subject_label FROM public.get_user_profile_public_v1(p_target::uuid);
    IF NOT FOUND THEN RAISE EXCEPTION 'Target unavailable'; END IF;
  END IF;
  INSERT INTO outing_ops_private.reports(reporter,request_id,kind,target,target_label,category,details)
    VALUES(me,p_request,p_kind,p_target,subject_label,p_category,p_details) RETURNING id INTO receipt;
  RETURN receipt;
END $$;

CREATE FUNCTION outing_ops_private.require_staff() RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NOT EXISTS (SELECT FROM outing_ops_private.staff WHERE user_id=auth.uid()) THEN RAISE insufficient_privilege; END IF;
END $$;

CREATE FUNCTION outing_ops_private.queue(p_state text,p_before bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM outing_ops_private.require_staff();
  RETURN (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.id DESC),'[]'::jsonb)
    FROM (SELECT id, kind, category, created_at FROM outing_ops_private.reports
      WHERE state=p_state AND (p_before IS NULL OR id<p_before) ORDER BY id DESC LIMIT 30) q);
END $$;

CREATE FUNCTION outing_ops_private.detail(p_id bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM outing_ops_private.require_staff();
  RETURN (SELECT (to_jsonb(r)-'request_id') || jsonb_build_object('reporter_name',coalesce(p.username,p.name), 'history',coalesce(
    (SELECT jsonb_agg(to_jsonb(d)-'report_id' ORDER BY revision) FROM outing_ops_private.decisions d WHERE report_id=r.id),'[]'::jsonb))
    FROM outing_ops_private.reports r LEFT JOIN public.profiles p ON p.id=r.reporter WHERE r.id=p_id);
END $$;

CREATE FUNCTION outing_ops_private.decide(p_id bigint,p_revision integer,p_state text,p_note text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE next_revision integer;
BEGIN
  PERFORM outing_ops_private.require_staff();
  p_note := btrim(coalesce(p_note,''));
  IF p_state IS NULL OR p_state NOT IN ('open','in_review','resolved','dismissed') OR length(p_note) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Choose a status and provide a decision note';
  END IF;
  UPDATE outing_ops_private.reports SET state=p_state,revision=revision+1
    WHERE id=p_id AND revision=p_revision AND state<>p_state RETURNING revision INTO next_revision;
  IF NOT FOUND THEN RAISE EXCEPTION 'Report changed. Refresh and try again.'; END IF;
  INSERT INTO outing_ops_private.decisions(report_id,revision,actor,state,note) VALUES(p_id,next_revision,auth.uid(),p_state,p_note);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA outing_ops_private FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA outing_ops_private TO authenticated;

CREATE FUNCTION public.submit_report_v1(p_request uuid,p_kind text,p_target text,p_category text,p_details text) RETURNS bigint
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT outing_ops_private.submit(p_request,p_kind,p_target,p_category,p_details) $$;
CREATE FUNCTION public.ops_queue_v1(p_state text,p_before bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT outing_ops_private.queue(p_state,p_before) $$;
CREATE FUNCTION public.ops_detail_v1(p_id bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT outing_ops_private.detail(p_id) $$;
CREATE FUNCTION public.ops_decide_v1(p_id bigint,p_revision integer,p_state text,p_note text) RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT outing_ops_private.decide(p_id,p_revision,p_state,p_note) $$;
REVOKE ALL ON FUNCTION public.submit_report_v1(uuid,text,text,text,text), public.ops_queue_v1(text,bigint),
  public.ops_detail_v1(bigint),public.ops_decide_v1(bigint,integer,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.submit_report_v1(uuid,text,text,text,text),public.ops_queue_v1(text,bigint),
  public.ops_detail_v1(bigint),public.ops_decide_v1(bigint,integer,text,text),outing_ops_private.submit(uuid,text,text,text,text),
  outing_ops_private.queue(text,bigint),outing_ops_private.detail(bigint),outing_ops_private.decide(bigint,integer,text,text) TO authenticated;

