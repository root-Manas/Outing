import React, { useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { FeedVideo } from '../../components/feed/FeedVideo.tsx';
import { FeedGlyph } from '../../components/feed/FeedGlyph.tsx';
import { PlaceLink } from '../../components/PlaceLink.tsx';
import { NeoBtn } from '../../components/NeoBtn.tsx';
import { Syne, Sans } from '../../components/Wordmark.tsx';
import { ActTag } from '../../components/Tags.tsx';
import { feedPreviewUrl } from '../../features/media/feedPreview.ts';
import { formatCommentTime } from '../../lib/format';
import type { FeedComment, Outing, Post } from '../../store/appStore.ts';
import { sp } from '../../theme/tokens.ts';
import { useTheme } from '../../theme/ThemeContext.tsx';

export type CommentSort = 'top' | 'new';

const EMPTY_COMMENTS: FeedComment[] = [];

function FeedPhoto({ uri, preview, author, background }: { uri: string; preview?: string; author: string; background: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <Image
      resizeMethod="resize"
      accessibilityLabel={`Photo by ${author}`}
      source={{ uri: (!failed && preview) || uri }}
      onError={preview && !failed ? () => setFailed(true) : undefined}
      style={[styles.photo, { backgroundColor: background }]}
      resizeMode="cover"
    />
  );
}

export interface FeedPostCardProps {
  post: Post;
  isLiked: boolean;
  saved: boolean;
  isOwnPost: boolean;
  expanded: boolean;
  playing: boolean;
  loadingThread: boolean;
  comments: FeedComment[];
  commentVotes: Record<number, number>;
  taggedOuting: Outing | null;
  ctaLabel: string | null;
  commentDraft: string;
  replyToCommentId: number | null;
  commentSort: CommentSort;
  rootLimit: number;
  isSubmittingComment: boolean;
  onOpenAuthor: (post: Post, isOwnPost: boolean) => void;
  onOpenComments: (postId: number) => void;
  onActivateVideo: (postId: number) => void;
  onOpenOuting: (outingId: number) => void;
  onOpenSharedOuting: (outingId: number) => void;
  onOpenConsent: (outingId: number) => void;
  onLikePost: (postId: number, currentlyLiked?: boolean) => void;
  onSharePost: (post: Post) => void;
  onToggleSaved: (postId: number) => void;
  onOpenOverflow: (post: Post, isOwnPost: boolean) => void;
  onChangeCommentSort: (postId: number, sort: CommentSort) => void;
  onChangeCommentDraft: (postId: number, text: string) => void;
  onSetReplyTo: (postId: number, commentId: number | null) => void;
  onSubmitComment: (postId: number) => void;
  onRetryComments: (postId: number) => void;
  onShowMoreComments: (postId: number) => void;
  onToggleCommentVote: (commentId: number, delta: 1 | -1) => void;
}

export const FeedPostCard = React.memo(function FeedPostCard({
  post,
  isLiked,
  saved,
  isOwnPost,
  expanded,
  playing,
  loadingThread,
  comments,
  commentVotes,
  taggedOuting,
  ctaLabel,
  commentDraft,
  replyToCommentId,
  commentSort,
  rootLimit,
  isSubmittingComment,
  onOpenAuthor,
  onOpenComments,
  onActivateVideo,
  onOpenOuting,
  onOpenSharedOuting,
  onOpenConsent,
  onLikePost,
  onSharePost,
  onToggleSaved,
  onOpenOverflow,
  onChangeCommentSort,
  onChangeCommentDraft,
  onSetReplyTo,
  onSubmitComment,
  onRetryComments,
  onShowMoreComments,
  onToggleCommentVote,
}: FeedPostCardProps) {
  const { t } = useTheme();
  const preview = feedPreviewUrl(post.mediaUrl, post.authorUserId);
  const commentCount = Math.max(post.comments || 0, comments.length);
  const likeCount = Math.max(0, post.likes || 0);

  const sortedComments = useMemo(() => {
    if (!expanded || comments.length === 0) return EMPTY_COMMENTS;
    const list = [...comments];
    if (commentSort === 'new') {
      return list.sort((a, b) => b.createdAt - a.createdAt);
    }
    return list.sort((a, b) => {
      const d = (b.score + (commentVotes[b.id] || 0)) - (a.score + (commentVotes[a.id] || 0));
      return d !== 0 ? d : b.createdAt - a.createdAt;
    });
  }, [expanded, comments, commentSort, commentVotes]);

  const childrenByParent = useMemo(() => {
    const map = new Map<number | null, FeedComment[]>();
    for (const c of sortedComments) {
      const key = c.parentId ?? null;
      const arr = map.get(key);
      if (arr) arr.push(c);
      else map.set(key, [c]);
    }
    return map;
  }, [sortedComments]);

  const rootComments = childrenByParent.get(null) ?? EMPTY_COMMENTS;
  const replyTarget = replyToCommentId ? sortedComments.find((c) => c.id === replyToCommentId) ?? null : null;

  const renderComment = (c: FeedComment, depth = 0): React.ReactNode => {
    const vote = commentVotes[c.id] || 0;
    const score = c.score + vote;
    const kids = childrenByParent.get(c.id) ?? EMPTY_COMMENTS;
    const isReply = depth > 0;
    return (
      <View
        key={c.id}
        style={[
          styles.commentNode,
          isReply && { borderLeftWidth: 2, borderLeftColor: t.borderHi, paddingLeft: 10, marginLeft: depth === 1 ? 8 : 4 },
        ]}
      >
        <View style={[styles.commentBody, !isReply && { backgroundColor: t.surfaceHigh, borderRadius: 10, padding: 10 }]}>
          <View style={styles.commentHeader}>
            <Sans size={12} weight="700" color={t.text}>{c.user}</Sans>
            <Sans size={11} color={t.textMute}>{formatCommentTime(c.createdAt)}</Sans>
          </View>
          <Sans size={14} color={t.text} style={styles.commentText}>{c.text}</Sans>
          <View style={styles.commentActions}>
            <View style={[styles.votePill, { borderColor: t.borderHi, backgroundColor: t.surface }]}>
              <Pressable accessibilityRole="button" accessibilityLabel="Upvote comment" accessibilityState={{ selected: vote === 1 }} onPress={() => onToggleCommentVote(c.id, 1)} style={styles.voteBtn}>
                <Sans size={11} weight="700" color={vote === 1 ? t.text : t.textMute}>▲</Sans>
              </Pressable>
              <Sans size={11} weight="700" color={t.text}>{score}</Sans>
              <Pressable accessibilityRole="button" accessibilityLabel="Downvote comment" accessibilityState={{ selected: vote === -1 }} onPress={() => onToggleCommentVote(c.id, -1)} style={styles.voteBtn}>
                <Sans size={11} weight="700" color={vote === -1 ? t.danger : t.textMute}>▼</Sans>
              </Pressable>
            </View>
            <Pressable accessibilityRole="button" onPress={() => onSetReplyTo(post.id, c.id)} style={styles.replyLink}>
              <Sans size={12} weight="700" color={t.text}>Reply</Sans>
            </Pressable>
          </View>
        </View>
        {kids.map((k) => renderComment(k, depth + 1))}
      </View>
    );
  };

  const ctaDisabled = ctaLabel === '✓ Joined' || ctaLabel === '⌚ Requested';

  return (
    <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.borderHi }]}>
      <View style={styles.headerRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`View ${post.user}'s profile`}
          onPress={() => onOpenAuthor(post, isOwnPost)}
          disabled={!isOwnPost && !post.authorUserId}
          style={[styles.avatar, { backgroundColor: t.surfaceHigh }]}
        >
          {post.avatarUrl ? (
            <Image resizeMethod="resize" source={{ uri: post.avatarUrl }} style={styles.avatarImage} />
          ) : (
            <Syne size={13} style={{ color: t.text }}>{post.avatar}</Syne>
          )}
        </Pressable>
        <View style={styles.authorMeta}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`View ${post.user}'s profile`}
            onPress={() => onOpenAuthor(post, isOwnPost)}
            disabled={!isOwnPost && !post.authorUserId}
            style={styles.authorNameBtn}
          >
            <Syne size={15} style={{ color: t.text }} numberOfLines={1}>{post.user}</Syne>
          </Pressable>
          <View style={styles.metaSubRow}>
            <Sans size={11} color={t.textDim}>{post.time}</Sans>
            <PlaceLink value={post.location} coords={post.postArea} color={t.textSub} size={12} />
          </View>
        </View>
        <ActTag id={post.activity} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Post options"
          onPress={() => onOpenOverflow(post, isOwnPost)}
          style={styles.overflowBtn}
        >
          <Sans size={16} weight="700" color={t.textSub}>•••</Sans>
        </Pressable>
      </View>

      {post.mediaUrl ? (
        post.mediaKind === 'video' ? (
          <FeedVideo
            key={post.mediaUrl}
            uri={post.mediaUrl}
            poster={preview}
            active={playing}
            onActivate={() => onActivateVideo(post.id)}
          />
        ) : (
          <FeedPhoto
            key={post.mediaUrl}
            uri={post.mediaUrl}
            preview={preview}
            author={post.user}
            background={t.surfaceHigh}
          />
        )
      ) : null}

      {post.text ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${expanded ? 'Collapse' : 'Expand'} replies: ${post.text}`}
          accessibilityState={{ expanded }}
          onPress={() => onOpenComments(post.id)}
          style={[styles.textWrap, { paddingTop: post.mediaUrl ? 12 : 4 }]}
        >
          <Sans size={post.mediaUrl ? 15 : 19} color={t.text} style={{ lineHeight: post.mediaUrl ? 22 : 28 }}>
            {post.text}
          </Sans>
        </Pressable>
      ) : null}

      {taggedOuting ? (
        <View style={[styles.outingCard, { backgroundColor: t.surfaceHigh }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open outing ${taggedOuting.title}`}
            onPress={() => onOpenOuting(taggedOuting.id)}
            style={styles.flexOne}
          >
            <Sans size={10} weight="700" color={t.textMute} style={{ letterSpacing: 0.6, marginBottom: 2 }}>
              {post.outingPhase === 'post' ? 'RECAP ✓' : 'PRE-OUTING'}
            </Sans>
            <Syne size={14} style={{ color: t.text }}>{taggedOuting.title}</Syne>
            <Sans size={11} color={t.textSub}>
              {taggedOuting.date} · {taggedOuting.time} · {taggedOuting.attendees} going
            </Sans>
          </Pressable>
          {ctaLabel ? (
            <NeoBtn small invert={ctaDisabled} disabled={ctaDisabled} onPress={() => onOpenConsent(taggedOuting.id)}>
              {ctaLabel}
            </NeoBtn>
          ) : null}
        </View>
      ) : post.outingId ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open tagged outing"
          onPress={() => onOpenSharedOuting(post.outingId!)}
          style={[styles.outingCard, { backgroundColor: t.surfaceHigh }]}
        >
          <View style={styles.flexOne}>
            <Sans size={10} weight="700" color={t.textMute} style={{ letterSpacing: 0.6, marginBottom: 2 }}>
              {post.outingPhase === 'post' ? 'RECAP ✓' : 'PRE-OUTING'}
            </Sans>
            <Syne size={14} style={{ color: t.text }}>Tagged outing</Syne>
            <Sans size={11} color={t.textSub}>Tap to view outing details</Sans>
          </View>
        </Pressable>
      ) : null}

      <View style={styles.actionBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Like post"
          accessibilityState={{ selected: isLiked }}
          onPress={() => onLikePost(post.id, isLiked)}
          style={styles.actionBtn}
        >
          <FeedGlyph name="heart" color={isLiked ? t.accent : t.text} filled={isLiked} />
          <Sans size={13} color={t.textSub}>{likeCount}</Sans>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={expanded ? 'Collapse replies' : 'Show replies'}
          accessibilityState={{ expanded }}
          onPress={() => onOpenComments(post.id)}
          style={styles.actionBtn}
        >
          <FeedGlyph name="comment" color={t.text} />
          <Sans size={13} color={t.textSub}>{commentCount}</Sans>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Share post"
          style={styles.actionBtn}
          onPress={() => onSharePost(post)}
        >
          <FeedGlyph name="share" color={t.text} />
        </Pressable>
        <View style={styles.flexOne} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Save post"
          accessibilityState={{ selected: saved }}
          onPress={() => onToggleSaved(post.id)}
          style={styles.actionBtn}
        >
          <FeedGlyph name="bookmark" color={saved ? t.accent : t.text} filled={saved} />
        </Pressable>
      </View>

      {expanded && (
        <View style={[styles.commentsSection, { borderTopColor: t.borderHi }]}>
          <View style={styles.commentsHeader}>
            <Syne size={15} style={{ color: t.text }}>Replies ({comments.length})</Syne>
            {comments.length > 1 && (
              <View style={styles.sortRow}>
                {(['top', 'new'] as const).map((sort) => (
                  <Pressable
                    key={sort}
                    accessibilityRole="button"
                    accessibilityState={{ selected: sort === commentSort }}
                    onPress={() => onChangeCommentSort(post.id, sort)}
                    style={[styles.sortBtn, sort === commentSort && { backgroundColor: t.invBg, borderRadius: 6 }]}
                  >
                    <Sans size={11} weight="700" color={sort === commentSort ? t.inv : t.textMute}>
                      {sort === 'top' ? 'Top' : 'New'}
                    </Sans>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
          {replyTarget && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel reply"
              onPress={() => onSetReplyTo(post.id, null)}
              style={[styles.replyBanner, { backgroundColor: t.surfaceHigh, borderColor: t.borderHi }]}
            >
              <Sans size={12} weight="600" color={t.text}>Replying to {replyTarget.user}</Sans>
              <Sans size={12} weight="700" color={t.textMute}>Cancel</Sans>
            </Pressable>
          )}
          <View style={styles.commentInputRow}>
            <TextInput
              accessibilityLabel="Write a reply"
              placeholder="Write a reply…"
              value={commentDraft}
              onChangeText={(text) => onChangeCommentDraft(post.id, text)}
              placeholderTextColor={t.textMute}
              maxLength={300}
              multiline
              style={[styles.commentInput, { backgroundColor: t.surface, borderWidth: 2, borderColor: t.borderHi, color: t.text }]}
            />
            <NeoBtn
              small
              invert
              disabled={isSubmittingComment || !commentDraft.trim()}
              onPress={() => onSubmitComment(post.id)}
            >
              {isSubmittingComment ? 'Sending…' : 'Send'}
            </NeoBtn>
          </View>
          {comments.length === 0 && loadingThread && (
            <Sans size={12} color={t.textMute}>Loading replies…</Sans>
          )}
          {comments.length === 0 && !loadingThread && commentCount > 0 && (
            <Pressable accessibilityRole="button" onPress={() => onRetryComments(post.id)}>
              <Sans size={13} color={t.accent}>Retry loading replies</Sans>
            </Pressable>
          )}
          {rootComments.slice(0, rootLimit).map((c) => renderComment(c))}
          {rootComments.length > rootLimit && (
            <Pressable
              accessibilityRole="button"
              onPress={() => onShowMoreComments(post.id)}
              style={styles.showMoreBtn}
            >
              <Sans size={13} color={t.accent}>Show more replies</Sans>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    marginBottom: 18,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 2,
    borderBottomWidth: 5,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  authorMeta: {
    flex: 1,
    gap: 2,
  },
  authorNameBtn: {
    alignSelf: 'flex-start',
  },
  metaSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: 6,
  },
  overflowBtn: {
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photo: {
    width: '100%',
    aspectRatio: 1,
  },
  textWrap: {
    paddingHorizontal: sp.md,
    paddingBottom: 6,
  },
  outingCard: {
    marginHorizontal: 12,
    marginVertical: 6,
    borderRadius: 12,
    borderWidth: 2,
    padding: 12,
    gap: sp.sm,
    flexDirection: 'row',
    alignItems: 'center',
  },
  flexOne: {
    flex: 1,
  },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingBottom: 3,
  },
  actionBtn: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: sp.sm,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  commentsSection: {
    borderTopWidth: 2,
    padding: 14,
    gap: sp.sm,
  },
  votePill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 6,
    paddingHorizontal: 6,
    gap: 6,
    minHeight: 28,
  },
  voteBtn: { paddingHorizontal: 4, paddingVertical: 2 },
  replyLink: { paddingHorizontal: 8, paddingVertical: 4 },
  replyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1.5,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  commentsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sortRow: {
    flexDirection: 'row',
    gap: 6,
  },
  sortBtn: {
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  commentInputRow: {
    flexDirection: 'row',
    gap: sp.sm,
    alignItems: 'center',
  },
  commentInput: {
    flex: 1,
    borderRadius: 18,
    fontFamily: 'DMSans_1',
    paddingHorizontal: 14,
    minHeight: 44,
    maxHeight: 110,
  },
  commentNode: {
    marginBottom: 6,
  },
  commentBody: {
    paddingVertical: 10,
  },
  commentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: sp.sm,
    marginBottom: sp.xs,
  },
  commentText: {
    lineHeight: 19,
    marginBottom: 6,
  },
  commentActions: {
    flexDirection: 'row',
    gap: 14,
    alignItems: 'center',
  },
  showMoreBtn: {
    paddingVertical: sp.sm,
  },
});
