-- Server-side product totals. No event stream, identifiers, payloads or coordinates.
CREATE SCHEMA IF NOT EXISTS outing_metrics;
REVOKE ALL ON SCHEMA outing_metrics FROM PUBLIC, anon, authenticated;
CREATE TABLE outing_metrics.daily_activity (
  day date NOT NULL,
  relation_name text NOT NULL,
  operation text NOT NULL,
  shard smallint NOT NULL,
  affected bigint NOT NULL,
  deleted_age_seconds double precision NOT NULL,
  PRIMARY KEY (day, relation_name, operation, shard)
);
REVOKE ALL ON outing_metrics.daily_activity FROM PUBLIC, anon, authenticated;

CREATE FUNCTION outing_metrics.count_changes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  total bigint;
  age_seconds double precision := 0;
BEGIN
  IF TG_OP = 'DELETE' AND TG_TABLE_NAME IN ('messages','posts') THEN
    SELECT count(*),coalesce(sum(greatest(0,extract(epoch FROM statement_timestamp()-r.created_at))),0)
      INTO total,age_seconds FROM changed_rows r;
  ELSE
    SELECT count(*) INTO total FROM changed_rows;
  END IF;
  IF total > 0 THEN
    INSERT INTO outing_metrics.daily_activity AS d
      VALUES ((statement_timestamp() AT TIME ZONE 'UTC')::date,TG_TABLE_NAME,TG_OP,pg_backend_pid()%16,total,age_seconds)
      ON CONFLICT (day,relation_name,operation,shard) DO UPDATE
        SET affected=d.affected+excluded.affected,
            deleted_age_seconds=d.deleted_age_seconds+excluded.deleted_age_seconds;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION outing_metrics.count_changes() FROM PUBLIC, anon, authenticated;
DO $$
DECLARE
  tbl text;
  op text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['posts','messages','outings','post_comments','post_likes','outing_attendees'] LOOP
    FOREACH op IN ARRAY ARRAY['INSERT','UPDATE','DELETE'] LOOP
      EXECUTE format('CREATE TRIGGER %I AFTER %s ON public.%I REFERENCING %s TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION outing_metrics.count_changes()',
        'count_' || lower(op),op,tbl,CASE WHEN op='DELETE' THEN 'OLD' ELSE 'NEW' END);
    END LOOP;
  END LOOP;
END;
$$;
CREATE VIEW outing_metrics.daily_totals AS
  SELECT day,relation_name,operation,sum(affected) AS affected,
    CASE WHEN operation='DELETE' AND relation_name IN ('posts','messages')
      THEN sum(deleted_age_seconds)/nullif(sum(affected),0) END AS mean_seconds_before_deletion
  FROM outing_metrics.daily_activity GROUP BY day,relation_name,operation;
REVOKE ALL ON outing_metrics.daily_totals FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA outing_metrics TO service_role;
GRANT SELECT ON outing_metrics.daily_totals TO service_role;
