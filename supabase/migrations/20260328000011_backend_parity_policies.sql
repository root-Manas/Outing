-- Backend parity policies for groups/outings/engagement/chat

-- GROUPS
DROP POLICY IF EXISTS "Users can create own groups." ON public.groups;
CREATE POLICY "Users can create own groups." ON public.groups
  FOR INSERT WITH CHECK (auth.uid() = host_id);

DROP POLICY IF EXISTS "Hosts can update own groups." ON public.groups;
CREATE POLICY "Hosts can update own groups." ON public.groups
  FOR UPDATE USING (auth.uid() = host_id);

DROP POLICY IF EXISTS "Hosts can delete own groups." ON public.groups;
CREATE POLICY "Hosts can delete own groups." ON public.groups
  FOR DELETE USING (auth.uid() = host_id);

-- GROUP_MEMBERS
DROP POLICY IF EXISTS "Users can add own group membership." ON public.group_members;
CREATE POLICY "Users can add own group membership." ON public.group_members
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can remove own group membership." ON public.group_members;
CREATE POLICY "Users can remove own group membership." ON public.group_members
  FOR DELETE USING (auth.uid() = user_id);

-- OUTINGS
DROP POLICY IF EXISTS "Hosts can create own outings." ON public.outings;
CREATE POLICY "Hosts can create own outings." ON public.outings
  FOR INSERT WITH CHECK (auth.uid() = host_id);

DROP POLICY IF EXISTS "Hosts can update own outings." ON public.outings;
CREATE POLICY "Hosts can update own outings." ON public.outings
  FOR UPDATE USING (auth.uid() = host_id);

DROP POLICY IF EXISTS "Hosts can delete own outings." ON public.outings;
CREATE POLICY "Hosts can delete own outings." ON public.outings
  FOR DELETE USING (auth.uid() = host_id);

-- OUTING_ATTENDEES
DROP POLICY IF EXISTS "Users can RSVP for themselves." ON public.outing_attendees;
CREATE POLICY "Users can RSVP for themselves." ON public.outing_attendees
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own attendance." ON public.outing_attendees;
CREATE POLICY "Users can update own attendance." ON public.outing_attendees
  FOR UPDATE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can leave own attendance." ON public.outing_attendees;
CREATE POLICY "Users can leave own attendance." ON public.outing_attendees
  FOR DELETE USING (auth.uid() = user_id);

-- POSTS ENGAGEMENT
DROP POLICY IF EXISTS "Users can like posts as self." ON public.post_likes;
CREATE POLICY "Users can like posts as self." ON public.post_likes
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can unlike posts as self." ON public.post_likes;
CREATE POLICY "Users can unlike posts as self." ON public.post_likes
  FOR DELETE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can comment as self." ON public.post_comments;
CREATE POLICY "Users can comment as self." ON public.post_comments
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- CONVERSATIONS
DROP POLICY IF EXISTS "Participants can view conversations." ON public.conversations;
CREATE POLICY "Participants can view conversations." ON public.conversations
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.conversation_participants cp
      WHERE cp.conversation_id = conversations.id AND cp.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Authenticated users can create conversations." ON public.conversations;
CREATE POLICY "Authenticated users can create conversations." ON public.conversations
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- CONVERSATION_PARTICIPANTS
DROP POLICY IF EXISTS "Users can view own conversation participation." ON public.conversation_participants;
CREATE POLICY "Users can view own conversation participation." ON public.conversation_participants
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can add themselves to conversations." ON public.conversation_participants;
CREATE POLICY "Users can add themselves to conversations." ON public.conversation_participants
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can remove themselves from conversations." ON public.conversation_participants;
CREATE POLICY "Users can remove themselves from conversations." ON public.conversation_participants
  FOR DELETE USING (auth.uid() = user_id);
