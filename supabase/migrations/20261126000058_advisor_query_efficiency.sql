-- Identity is constant within a request. An InitPlan evaluates it once per statement.
ALTER POLICY "Activities are viewable by authenticated users." ON public.activities
  USING (((SELECT auth.uid()) IS NOT NULL));
ALTER POLICY "Users can block others." ON public.blocks
  WITH CHECK (((SELECT auth.uid()) = blocker_id));
ALTER POLICY "Users can see who they blocked." ON public.blocks
  USING (((SELECT auth.uid()) = blocker_id));
ALTER POLICY "Users can unblock." ON public.blocks
  USING (((SELECT auth.uid()) = blocker_id));
ALTER POLICY "Users can remove themselves from conversations." ON public.conversation_participants
  USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "Authenticated users can create conversations." ON public.conversations
  WITH CHECK (((SELECT auth.uid()) IS NOT NULL));
ALTER POLICY "Participants can view conversations." ON public.conversations
  USING ((EXISTS ( SELECT 1
   FROM conversation_participants cp
  WHERE ((cp.conversation_id = conversations.id) AND (cp.user_id = (SELECT auth.uid()))))));
ALTER POLICY "Users can follow others." ON public.follows
  WITH CHECK (((SELECT auth.uid()) = follower_id));
ALTER POLICY "Users can see who they follow and who follows them." ON public.follows
  USING ((((SELECT auth.uid()) = follower_id) OR ((SELECT auth.uid()) = following_id)));
ALTER POLICY "Users can unfollow." ON public.follows
  USING (((SELECT auth.uid()) = follower_id));
ALTER POLICY "Users can add own group membership." ON public.group_members
  WITH CHECK (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can remove own group membership." ON public.group_members
  USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can view own group memberships." ON public.group_members
  USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "Hosts can delete own groups." ON public.groups
  USING (((SELECT auth.uid()) = host_id));
ALTER POLICY "Hosts can update own groups." ON public.groups
  USING (((SELECT auth.uid()) = host_id));
ALTER POLICY "Users can create own groups." ON public.groups
  WITH CHECK (((SELECT auth.uid()) = host_id));
ALTER POLICY "Users can view groups they host or joined." ON public.groups
  USING ((((SELECT auth.uid()) = host_id) OR (EXISTS ( SELECT 1
   FROM group_members gm
  WHERE ((gm.group_id = groups.id) AND (gm.user_id = (SELECT auth.uid())))))));
ALTER POLICY "Participants can view message read receipts." ON public.message_read_receipts
  USING ((EXISTS ( SELECT 1
   FROM (messages m
     JOIN conversation_participants cp ON ((cp.conversation_id = m.conversation_id)))
  WHERE ((m.id = message_read_receipts.message_id) AND (cp.user_id = (SELECT auth.uid()))))));
ALTER POLICY "Users can insert own message read receipts." ON public.message_read_receipts
  WITH CHECK ((((SELECT auth.uid()) = user_id) AND (EXISTS ( SELECT 1
   FROM (messages m
     JOIN conversation_participants cp ON ((cp.conversation_id = m.conversation_id)))
  WHERE ((m.id = message_read_receipts.message_id) AND (cp.user_id = (SELECT auth.uid())))))));
ALTER POLICY "Users can update own message read receipts." ON public.message_read_receipts
  USING ((((SELECT auth.uid()) = user_id) AND (EXISTS ( SELECT 1
   FROM (messages m
     JOIN conversation_participants cp ON ((cp.conversation_id = m.conversation_id)))
  WHERE ((m.id = message_read_receipts.message_id) AND (cp.user_id = (SELECT auth.uid())))))))
  WITH CHECK ((((SELECT auth.uid()) = user_id) AND (EXISTS ( SELECT 1
   FROM (messages m
     JOIN conversation_participants cp ON ((cp.conversation_id = m.conversation_id)))
  WHERE ((m.id = message_read_receipts.message_id) AND (cp.user_id = (SELECT auth.uid())))))));
ALTER POLICY "Messages are viewable by participants." ON public.messages
  USING ((EXISTS ( SELECT 1
   FROM conversation_participants
  WHERE ((conversation_participants.conversation_id = messages.conversation_id) AND (conversation_participants.user_id = (SELECT auth.uid()))))));
ALTER POLICY "Users can edit own messages in joined conversations." ON public.messages
  USING ((((SELECT auth.uid()) = sender_id) AND (EXISTS ( SELECT 1
   FROM conversation_participants cp
  WHERE ((cp.conversation_id = messages.conversation_id) AND (cp.user_id = (SELECT auth.uid())))))))
  WITH CHECK (((SELECT auth.uid()) = sender_id));
ALTER POLICY "Users can send own messages to joined conversations." ON public.messages
  WITH CHECK ((((SELECT auth.uid()) = sender_id) AND (EXISTS ( SELECT 1
   FROM conversation_participants cp
  WHERE ((cp.conversation_id = messages.conversation_id) AND (cp.user_id = (SELECT auth.uid())))))));
ALTER POLICY "Users can leave own attendance." ON public.outing_attendees
  USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can update own attendance." ON public.outing_attendees
  USING (((SELECT auth.uid()) = user_id))
  WITH CHECK (can_write_own_attendance_v1(outing_id, user_id, status));
ALTER POLICY "Users can view own outing attendance." ON public.outing_attendees
  USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "Hosts can create own outings." ON public.outings
  WITH CHECK (((SELECT auth.uid()) = host_id));
ALTER POLICY "Hosts can delete own outings." ON public.outings
  USING (((SELECT auth.uid()) = host_id));
ALTER POLICY "Hosts can update own outings." ON public.outings
  USING (((SELECT auth.uid()) = host_id));
ALTER POLICY "Users can view public outings or own/joined private outings." ON public.outings
  USING ((((SELECT auth.uid()) IS NOT NULL) AND ((COALESCE(is_private, false) = false) OR ((SELECT auth.uid()) = host_id) OR (EXISTS ( SELECT 1
   FROM outing_attendees oa
  WHERE ((oa.outing_id = outings.id) AND (oa.user_id = (SELECT auth.uid()))))))));
ALTER POLICY "Authenticated users can view comments." ON public.post_comments
  USING (((SELECT auth.uid()) IS NOT NULL));
ALTER POLICY "Users can comment as self." ON public.post_comments
  WITH CHECK (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can like posts as self." ON public.post_likes
  WITH CHECK (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can unlike posts as self." ON public.post_likes
  USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can view own likes." ON public.post_likes
  USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can create posts." ON public.posts
  WITH CHECK (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can delete own posts." ON public.posts
  USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can update own posts." ON public.posts
  USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can view own posts only." ON public.posts
  USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can insert own profile." ON public.profiles
  WITH CHECK (((SELECT auth.uid()) = id));
ALTER POLICY "Users can update own profile." ON public.profiles
  USING (((SELECT auth.uid()) = id));
ALTER POLICY "Users can view own profile." ON public.profiles
  USING (((SELECT auth.uid()) = id));
ALTER POLICY "Users can add own activities." ON public.user_activities
  WITH CHECK (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can delete own activities." ON public.user_activities
  USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can view own user_activities." ON public.user_activities
  USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can delete own devices." ON public.user_devices
  USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can insert own devices." ON public.user_devices
  WITH CHECK (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can update own devices." ON public.user_devices
  USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can view own devices." ON public.user_devices
  USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can delete own notifications." ON public.user_notifications
  USING (((SELECT auth.uid()) = recipient_user_id));
ALTER POLICY "Users can update own notifications." ON public.user_notifications
  USING (((SELECT auth.uid()) = recipient_user_id));
ALTER POLICY "Users can view own notifications." ON public.user_notifications
  USING (((SELECT auth.uid()) = recipient_user_id));
ALTER POLICY "Users can insert own settings." ON public.user_settings
  WITH CHECK (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can update own settings." ON public.user_settings
  USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can view own settings." ON public.user_settings
  USING (((SELECT auth.uid()) = user_id));

-- Index child keys used for joins and for checks when a referenced row changes.
CREATE INDEX user_activities_activity_id_idx ON public.user_activities (activity_id);
CREATE INDEX groups_activity_id_idx ON public.groups (activity_id);
CREATE INDEX groups_host_id_idx ON public.groups (host_id);
CREATE INDEX outings_activity_id_idx ON public.outings (activity_id);
CREATE INDEX post_likes_user_id_idx ON public.post_likes (user_id);
CREATE INDEX post_comments_user_id_idx ON public.post_comments (user_id);
CREATE INDEX messages_sender_id_idx ON public.messages (sender_id);
CREATE INDEX user_notifications_actor_user_id_idx ON public.user_notifications (actor_user_id);
CREATE INDEX user_notifications_post_id_idx ON public.user_notifications (post_id);
CREATE INDEX user_notifications_outing_id_idx ON public.user_notifications (outing_id);
CREATE INDEX user_notifications_group_id_idx ON public.user_notifications (group_id);
CREATE INDEX user_notifications_conversation_id_idx ON public.user_notifications (conversation_id);
CREATE INDEX push_deliveries_device_id_idx ON outing_chat_private.push_deliveries (device_id);
CREATE INDEX push_deliveries_auth_session_id_idx ON outing_chat_private.push_deliveries (auth_session_id);
CREATE INDEX live_delivery_queue_recipient_idx ON outing_chat_private.live_delivery_queue (recipient);

-- These triggers are invoked by PostgreSQL. App roles do not call them directly.
-- Hosted projects may include the dashboard's automatic RLS trigger helper.
DO $$
BEGIN
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_updated_at_v1() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.set_updated_at_v1() SECURITY INVOKER;

-- Compatibility aliases only delegate to the authenticated entry point.
ALTER FUNCTION public.get_feed_v1(uuid,float8,float8,float8,integer,integer) SECURITY INVOKER;
ALTER FUNCTION public.get_or_create_direct_conversation_v1(uuid) SECURITY INVOKER;
ALTER FUNCTION public.get_or_create_direct_conversation_v3(uuid) SECURITY INVOKER;
ALTER FUNCTION public.get_my_app_snapshot() SECURITY INVOKER;
ALTER FUNCTION public.set_my_location_v1(float8,float8,text) SECURITY INVOKER;
