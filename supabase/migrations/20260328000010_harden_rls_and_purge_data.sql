-- Production hardening: remove broad read access and purge existing app data

-- 1) Replace permissive read policies with user-scoped access
DROP POLICY IF EXISTS "Public profiles are viewable by everyone." ON public.profiles;
CREATE POLICY "Users can view own profile." ON public.profiles
  FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "Public groups are viewable by everyone." ON public.groups;
DROP POLICY IF EXISTS "Group members can see private groups." ON public.groups;
CREATE POLICY "Users can view groups they host or joined." ON public.groups
  FOR SELECT USING (
    auth.uid() = host_id
    OR EXISTS (
      SELECT 1 FROM public.group_members gm
      WHERE gm.group_id = groups.id AND gm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Outings are viewable by everyone." ON public.outings;
CREATE POLICY "Users can view own outings or joined outings." ON public.outings
  FOR SELECT USING (
    auth.uid() = host_id
    OR EXISTS (
      SELECT 1 FROM public.outing_attendees oa
      WHERE oa.outing_id = outings.id AND oa.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Posts are viewable by everyone." ON public.posts;
CREATE POLICY "Users can view own posts only." ON public.posts
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Activities are viewable by everyone." ON public.activities;
CREATE POLICY "Activities are viewable by authenticated users." ON public.activities
  FOR SELECT USING (auth.uid() IS NOT NULL);

-- 2) Add missing own-data read policies for relation tables
DROP POLICY IF EXISTS "Users can view own user_activities." ON public.user_activities;
CREATE POLICY "Users can view own user_activities." ON public.user_activities
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view own group memberships." ON public.group_members;
CREATE POLICY "Users can view own group memberships." ON public.group_members
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view own outing attendance." ON public.outing_attendees;
CREATE POLICY "Users can view own outing attendance." ON public.outing_attendees
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view own likes." ON public.post_likes;
CREATE POLICY "Users can view own likes." ON public.post_likes
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view own comments." ON public.post_comments;
CREATE POLICY "Users can view own comments." ON public.post_comments
  FOR SELECT USING (auth.uid() = user_id);

-- 3) Purge all existing app data (except activities taxonomy)
TRUNCATE TABLE
  public.messages,
  public.conversation_participants,
  public.conversations,
  public.post_comments,
  public.post_likes,
  public.posts,
  public.outing_attendees,
  public.outings,
  public.group_members,
  public.groups,
  public.follows,
  public.blocks,
  public.user_activities,
  public.profiles
RESTART IDENTITY CASCADE;
