BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions, pg_temp;
SELECT plan(4);
SELECT ok(NOT has_schema_privilege('authenticated','outing_metrics','USAGE'),'app accounts cannot access activity totals');
SELECT ok(has_table_privilege('service_role','outing_metrics.daily_totals','SELECT'),'service can report totals');
CREATE TEMP TABLE metric_fixture AS SELECT gen_random_uuid() AS owner;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT owner,'{}'::jsonb FROM metric_fixture;
CREATE TEMP TABLE metric_before AS SELECT coalesce(sum(affected),0) AS qty FROM outing_metrics.daily_totals
  WHERE relation_name='posts' AND operation='DELETE' AND day=(now() AT TIME ZONE 'UTC')::date;
INSERT INTO public.posts(user_id,text,created_at) SELECT owner,'timing fixture',now()-interval '5 seconds' FROM metric_fixture;
DELETE FROM public.posts WHERE user_id=(SELECT owner FROM metric_fixture);
SELECT is((SELECT sum(affected) FROM outing_metrics.daily_totals WHERE relation_name='posts' AND operation='DELETE'
  AND day=(now() AT TIME ZONE 'UTC')::date), (SELECT qty+1 FROM metric_before),'counts committed mutations within their transaction');
SELECT ok((SELECT sum(deleted_age_seconds)>=5 FROM outing_metrics.daily_activity WHERE relation_name='posts' AND operation='DELETE'),'collects aggregate content age');
SELECT * FROM finish();
ROLLBACK;
