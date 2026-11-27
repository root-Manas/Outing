-- Chat's delete RPC tombstones the row. Count that first transition separately
-- from a physical purge and an ordinary edit.
CREATE FUNCTION outing_metrics.count_message_removal() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO outing_metrics.daily_activity AS d
    VALUES ((statement_timestamp() AT TIME ZONE 'UTC')::date,'messages','SOFT_DELETE',pg_backend_pid()%16,1,
      greatest(0,extract(epoch FROM statement_timestamp()-OLD.created_at)))
    ON CONFLICT (day,relation_name,operation,shard) DO UPDATE
      SET affected=d.affected+1,deleted_age_seconds=d.deleted_age_seconds+excluded.deleted_age_seconds;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION outing_metrics.count_message_removal() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER count_message_removal AFTER UPDATE OF is_deleted ON public.messages FOR EACH ROW
  WHEN (OLD.is_deleted IS DISTINCT FROM TRUE AND NEW.is_deleted IS TRUE)
  EXECUTE FUNCTION outing_metrics.count_message_removal();
CREATE OR REPLACE VIEW outing_metrics.daily_totals AS
  SELECT day,relation_name,operation,sum(affected) AS affected,
    CASE WHEN operation IN ('DELETE','SOFT_DELETE') AND relation_name IN ('posts','messages')
      THEN sum(deleted_age_seconds)/nullif(sum(affected),0) END AS mean_seconds_before_deletion
  FROM outing_metrics.daily_activity GROUP BY day,relation_name,operation;
