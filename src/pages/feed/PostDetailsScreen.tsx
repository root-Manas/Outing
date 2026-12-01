import { PlaceLink } from '../../components/PlaceLink.tsx';
import { FeedVideo } from '../../components/feed/FeedVideo.tsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { Header } from '../../components/Header.tsx';
import { Syne, Sans } from '../../components/Wordmark.tsx';
import { ActTag } from '../../components/Tags.tsx';
import { useAppStore, type Post } from '../../store/appStore.ts';

export function PostDetailsScreen({ route, navigation }: any) {
  const { t } = useTheme();
  const isFocused = useIsFocused();
  const [videoInView, setVideoInView] = useState(true);
  const videoBottom = useRef(0);
  const commentInput = useRef<TextInput>(null);
  const postId = route?.params?.postId as number;
  const posts = useAppStore((s) => s.posts);
  const outings = useAppStore((s) => s.outings);
  const commentsByPost = useAppStore((s) => s.commentsByPost);
  const likedPosts = useAppStore((s) => s.likedPosts);
  const session = useAppStore((s) => s.session);
  const likePost = useAppStore((s) => s.likePost);
  const addComment = useAppStore((s) => s.addComment);
  const fetchPostComments = useAppStore((s) => s.fetchPostComments);
  const updatePost = useAppStore((s) => s.updatePost);
  const deletePost = useAppStore((s) => s.deletePost);
  const toggleCommentVote = useAppStore((s) => s.toggleCommentVote);
  const commentVotes = useAppStore((s) => s.commentVotes);
  const [commentDraft, setCommentDraft] = useState('');
  const [replyToCommentId, setReplyToCommentId] = useState<number | null>(null);
  const [editVisible, setEditVisible] = useState(false);
  const [editDraft, setEditDraft] = useState('');
  const [editBusy, setEditBusy] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [editError, setEditError] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);

  const sharedPost: Post | null = session?.user?.id && route.params.sharedFor === session.user.id ? route.params.sharedPost : null;
  const post = useMemo(() => posts.find((p) => p.id === postId) || sharedPost || null, [posts, postId, sharedPost]);

  const loadedPostId = post?.id;
  useEffect(() => {
    if (loadedPostId !== undefined) void fetchPostComments(loadedPostId);
  }, [fetchPostComments, loadedPostId]);

  if (!post) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <Header back onBack={() => navigation.goBack()} title="Post" showNotification={false} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <Syne size={18} style={{ color: t.text, marginBottom: 8 }}>Post not found</Syne>
          <Sans size={13} color={t.textDim}>This post may have been removed.</Sans>
        </View>
      </View>
    );
  }

  const taggedOuting = post.outingId ? outings.find((o) => o.id === post.outingId) : null;
  const comments = commentsByPost[post.id] || [];
  const liked = !!likedPosts[post.id];
  const sortedComments = [...comments].sort((a, b) => a.createdAt - b.createdAt);
  const isOwnPost =
    session?.user?.id ? post.authorUserId === session.user.id : post.user === 'You';

  const openAuthor = () => {
    if (isOwnPost && session?.user.id) navigation.navigate('UserDetails', { userUid: session.user.id });
    else if (post.authorUserId) navigation.navigate('UserDetails', { userUid: post.authorUserId });
  };

  const openEdit = () => {
    setDeleteConfirm(false);
    setEditError('');
    setEditDraft(post.text || '');
    setEditVisible(true);
  };

  const saveEdit = async () => {
    if (editBusy) return;
    const nextText = editDraft.trim();
    if (!nextText && !post.mediaUrl) { setEditError('Add a caption.'); return; }
    setEditBusy(true);
    const result = await updatePost(post.id, nextText, post);
    setEditBusy(false);
    if (result.error) setEditError(result.error);
    else {
      if (sharedPost?.id === post.id) navigation.setParams({ sharedPost: { ...sharedPost, text: nextText } });
      setEditVisible(false);
    }
  };
  const confirmDelete = async () => {
    if (editBusy) return;
    setEditBusy(true);
    const removed = await deletePost(post.id, post);
    setEditBusy(false);
    if (removed) { setEditVisible(false); navigation.goBack(); }
    else setEditError('Could not delete this post. Try again.');
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header back onBack={() => navigation.goBack()} title="Post" showNotification={false} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
        scrollEventThrottle={64}
        onScroll={({nativeEvent}) => setVideoInView(nativeEvent.contentOffset.y < videoBottom.current)}>
        <View style={{ borderWidth: 1, borderRadius: 18, overflow: 'hidden', borderColor: t.border, backgroundColor: t.surface }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', padding: 16, gap: 10 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`View ${post.user}'s profile`}
              onPress={openAuthor} disabled={!isOwnPost && !post.authorUserId}
              style={{ width: 44, height: 44, borderRadius: 22, overflow: 'hidden', backgroundColor: t.surfaceHigh, borderWidth: 2, borderColor: t.border, alignItems: 'center', justifyContent: 'center' }}>
              {post.avatarUrl ? (
                <Image resizeMethod="resize" source={{ uri: post.avatarUrl }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
              ) : (
                <Syne size={12} style={{ color: t.text }}>{post.avatar}</Syne>
              )}
            </Pressable>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Pressable accessibilityRole="button" accessibilityLabel={`View ${post.user}'s profile`}
                  onPress={openAuthor} disabled={!isOwnPost && !post.authorUserId}>
                  <Syne size={14} style={{ color: t.text }}>{post.user}</Syne>
                </Pressable>
                <ActTag id={post.activity} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', columnGap: 6, flexWrap: 'wrap' }}>
                <Sans size={11} color={t.textDim}>{post.time}</Sans>
                <PlaceLink value={post.location} coords={post.postArea} size={12} color={t.textSub} />
              </View>
            </View>
          </View>

          <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
            <Sans size={15} color={t.text} style={{ lineHeight: 23 }}>{post.text}</Sans>
          </View>

          {isOwnPost ? (
            <View style={{ paddingHorizontal: 16, paddingBottom: 14 }}>
              <Pressable onPress={openEdit} style={{ alignSelf: 'flex-start', borderWidth: 1, borderColor: t.border, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: t.surfaceHigh }}>
                <Sans size={11} weight="700" color={t.text}>Edit Post</Sans>
              </Pressable>
            </View>
          ) : (
            <Pressable accessibilityRole="button" style={{ alignSelf: 'flex-start', marginHorizontal: 16, paddingVertical: 10 }}
              onPress={() => navigation.navigate('Report', { kind: 'post', target: String(post.id), label: post.user })}>
              <Sans size={12} color={t.textSub}>Report post</Sans>
            </Pressable>
          )}

          {post.mediaUrl ? (
            post.mediaKind === 'video' ? (
              <View onLayout={({nativeEvent: {layout}}) => { videoBottom.current = layout.y + layout.height + 16; }}>
                <FeedVideo key={post.mediaUrl} uri={post.mediaUrl} active={isFocused && videoInView && !editVisible} />
              </View>
            ) : (
              <Image resizeMethod="resize" source={{ uri: post.mediaUrl }} style={{ width: '100%', height: 280, backgroundColor: t.surfaceHigh }} resizeMode="cover" />
            )
          ) : null}

          {taggedOuting ? (
            <Pressable onPress={() => navigation.navigate('OutingDetails', { outingId: taggedOuting.id })} style={{ borderTopWidth: 1, borderTopColor: t.border, padding: 14 }}>
              <Sans size={9} weight="700" color={t.textDim} style={{ letterSpacing: 1, marginBottom: 3 }}>TAGGED OUTING</Sans>
              <Syne size={13} style={{ color: t.text }}>{taggedOuting.title}</Syne>
              <Sans size={11} color={t.textDim}>{taggedOuting.date} · {taggedOuting.time}</Sans>
            </Pressable>
          ) : null}

          <View style={{ borderTopWidth: 1, borderTopColor: t.border, flexDirection: 'row' }}>
            <Pressable onPress={() => likePost(post.id)} style={{ flex: 1, alignItems: 'center', paddingVertical: 12 }}>
              <Sans size={12} weight={liked ? '700' : '500'} color={liked ? t.accent : t.textDim}>{liked ? '♥' : '♡'} {post.likes}</Sans>
            </Pressable>
            <View style={{ width: 1, backgroundColor: t.border }} />
            <Pressable onPress={() => commentInput.current?.focus()} style={{ flex: 1, alignItems: 'center', paddingVertical: 12 }}>
              <Sans size={12} color={t.textDim}>💬 {comments.length}</Sans>
            </Pressable>
          </View>
        </View>

        <View style={{ marginTop: 14, borderWidth: 1, borderRadius: 18, overflow: 'hidden', borderColor: t.border, backgroundColor: t.surface }}>
          <View style={{ padding: 12, borderBottomWidth: 1, borderBottomColor: t.border }}>
            <Syne size={13} style={{ color: t.text }}>Comments</Syne>
          </View>
          {sortedComments.length === 0 ? (
            <View style={{ padding: 16 }}>
              <Sans size={12} color={t.textDim}>No comments yet.</Sans>
            </View>
          ) : (
            sortedComments.map((c) => {
              const vote = commentVotes[c.id] || 0;
              const score = c.score + vote;
              return (
                <View key={c.id} style={{ paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: t.border }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                    <Syne size={12} style={{ color: t.text }}>{c.user}</Syne>
                    <Pressable onPress={() => setReplyToCommentId(c.id)}>
                      <Sans size={11} weight="700" color={t.textDim}>Reply</Sans>
                    </Pressable>
                  </View>
                  <Sans size={13} color={t.textSub}>{c.text}</Sans>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 }}>
                    <Pressable onPress={() => toggleCommentVote(c.id, 1)}><Sans size={12} color={vote === 1 ? t.accent : t.textDim}>▲</Sans></Pressable>
                    <Sans size={12} weight="700" color={t.textDim}>{score}</Sans>
                    <Pressable onPress={() => toggleCommentVote(c.id, -1)}><Sans size={12} color={vote === -1 ? t.danger : t.textDim}>▼</Sans></Pressable>
                  </View>
                </View>
              );
            })
          )}
          <View style={{ padding: 12, borderTopWidth: 1, borderTopColor: t.border }}>
            {replyToCommentId ? (
              <View style={{ marginBottom: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Sans size={11} color={t.textDim}>Replying to comment #{replyToCommentId}</Sans>
                <Pressable onPress={() => setReplyToCommentId(null)}>
                  <Sans size={11} weight="700" color={t.textDim}>Clear</Sans>
                </Pressable>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                ref={commentInput}
                value={commentDraft}
                onChangeText={setCommentDraft}
                placeholder="Write a comment..."
                placeholderTextColor={t.textDim}
                multiline
                style={{ flex: 1, borderWidth: 1, borderColor: t.border, backgroundColor: t.bg, color: t.text, fontFamily: 'DMSans_1', paddingHorizontal: 10, paddingVertical: 8, minHeight: 42 }}
              />
              <Pressable
                disabled={commentBusy || !commentDraft.trim()}
                onPress={async () => {
                  const trimmed = commentDraft.trim();
                  if (!trimmed || commentBusy) return;
                  setCommentBusy(true);
                  try {
                    const added = await addComment(post.id, trimmed, replyToCommentId);
                    if (added) {
                      setCommentDraft('');
                      setReplyToCommentId(null);
                    }
                  } finally {
                    setCommentBusy(false);
                  }
                }}
                style={{ alignSelf: 'flex-end', borderWidth: 1, borderColor: t.border, backgroundColor: t.text, paddingHorizontal: 12, paddingVertical: 10 }}
              >
                <Sans size={12} weight="700" color={t.bg}>{commentBusy ? 'Sending…' : 'Send'}</Sans>
              </Pressable>
            </View>
          </View>
        </View>
      </ScrollView>

      <Modal visible={editVisible} transparent animationType="none" onRequestClose={() => { if (!editBusy) setEditVisible(false); }}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'center', padding: 16 }}>
          <View style={{ backgroundColor: t.bg, borderWidth: 1, borderColor: t.border }}>
            <View style={{ padding: 14, borderBottomWidth: 1, borderBottomColor: t.border }}>
              <Syne size={16} style={{ color: t.text }}>{deleteConfirm ? 'Delete this post?' : 'Edit Post'}</Syne>
            </View>
            <View style={{ padding: 14 }}>
              {!deleteConfirm && <TextInput
                value={editDraft}
                onChangeText={setEditDraft}
                multiline
                maxLength={Math.max(500, post.text.length)}
                placeholder="Update your post..."
                placeholderTextColor={t.textDim}
                style={{ minHeight: 120, borderWidth: 1, borderRadius: 18, overflow: 'hidden', borderColor: t.border, backgroundColor: t.surface, color: t.text, fontFamily: 'DMSans_1', paddingHorizontal: 10, paddingVertical: 8, textAlignVertical: 'top' }}
              />}
              {editError ? <Sans size={12} color={t.danger}>{editError}</Sans> : null}
              {!deleteConfirm && <Pressable disabled={editBusy} onPress={() => { setEditError(''); setDeleteConfirm(true); }} style={{paddingVertical: 10}}>
                <Sans size={12} color={t.danger}>Delete post</Sans>
              </Pressable>}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                <Pressable disabled={editBusy} onPress={() => setEditVisible(false)} style={{ flex: 1, alignItems: 'center', borderWidth: 1, borderColor: t.border, paddingVertical: 10 }}>
                  <Sans size={12} weight="700" color={t.textDim}>Cancel</Sans>
                </Pressable>
                <Pressable disabled={editBusy} onPress={() => void (deleteConfirm ? confirmDelete() : saveEdit())} style={{ flex: 1, alignItems: 'center', borderWidth: 1, borderColor: t.text, backgroundColor: t.text, paddingVertical: 10 }}>
                  <Sans size={12} weight="700" color={t.bg}>{deleteConfirm ? (editBusy ? 'Deleting…' : 'Delete') : (editBusy ? 'Saving...' : 'Save')}</Sans>
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
