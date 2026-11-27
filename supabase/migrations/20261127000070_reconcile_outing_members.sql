-- Only reconcile groups owned exclusively by the outing creation flow.
-- Admin membership is independently granted; preserve it even without a seat.
CREATE FUNCTION outing_access_private.reconcile_outing_members() RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
WITH managed AS MATERIALIZED (
  SELECT * FROM outing_access_private.managed_outing_groups
), expected AS MATERIALIZED (
  SELECT group_id,conversation_id,host_id AS user_id,'admin'::public.group_role AS role FROM managed
  UNION ALL
  SELECT m.group_id,m.conversation_id,a.user_id,'member'::public.group_role
  FROM managed m JOIN public.outing_attendees a ON a.outing_id=m.outing_id
  WHERE a.user_id<>m.host_id AND a.status IN ('going','attended','missed')
    AND NOT EXISTS (SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id)
      IN ((m.host_id,a.user_id),(a.user_id,m.host_id)))
), add_members AS (
  INSERT INTO public.group_members AS gm(group_id,user_id,role)
  SELECT group_id,user_id,role FROM expected ON CONFLICT(group_id,user_id)
    DO UPDATE SET role='admin' WHERE EXCLUDED.role='admin' AND gm.role IS DISTINCT FROM 'admin'
), add_chat AS (
  INSERT INTO public.conversation_participants(conversation_id,user_id)
  SELECT conversation_id,user_id FROM expected ON CONFLICT(conversation_id,user_id) DO NOTHING
), remove_chat AS (
  DELETE FROM public.conversation_participants p USING managed m WHERE p.conversation_id=m.conversation_id
    AND NOT EXISTS (SELECT FROM expected e WHERE e.conversation_id=p.conversation_id AND e.user_id=p.user_id)
    AND NOT EXISTS (SELECT FROM public.group_members gm WHERE gm.group_id=m.group_id AND gm.user_id=p.user_id AND gm.role='admin')
)
DELETE FROM public.group_members gm USING managed m WHERE gm.group_id=m.group_id AND gm.role='member'
  AND NOT EXISTS (SELECT FROM expected e WHERE e.group_id=gm.group_id AND e.user_id=gm.user_id);
$$;
REVOKE ALL ON FUNCTION outing_access_private.reconcile_outing_members() FROM PUBLIC,anon,authenticated,service_role;
SELECT outing_access_private.reconcile_outing_members();
