import React, { useEffect, useMemo, useState } from 'react';
import { Image, LayoutAnimation, Linking, Modal, Pressable, ScrollView, Share, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { sp } from '../theme/tokens';
import { ACTIVITIES, MOCK_POSTS, PEOPLE, Post } from '../data/mock';
import { NeoCard } from '../components/NeoCard';
import { NeoBtn } from '../components/NeoBtn';
import { Header } from '../components/Header';
import { Syne, Sans } from '../components/Wordmark';
import { ActTag, PtsTag, SkillTag, TrustedBadge } from '../components/Tags';
import { FadeInUp } from '../components/FadeInUp';
import { useAppStore } from '../store/appStore';
import { navigateToChatThread } from '../navigation/routeHelpers';
import { Asset as PickerAsset, launchImageLibrary } from 'react-native-image-picker';
import { ComposerMediaKind, ComposerMode, getComposerValidationError } from './feedComposerValidation';

type CommentSort = 'top' | 'new';

interface FeedComment {
  id: number;
  parentId: number | null;
  user: string;
  text: string;
  createdAt: number;
  score: number;
}

interface ComposerMedia {
  uri: string;
  kind: Exclude<ComposerMediaKind, null>;
  name?: string;
  mimeType?: string;
}

const formatCommentTime = (ts: number) => {
  const diff = Date.now() - ts;
  const mins = Math.max(1, Math.floor(diff / 60000));
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
};

const inferMediaKind = (mimeType?: string | null, uri?: string | null): Exclude<ComposerMediaKind, null> | null => {
  const mime = (mimeType || '').toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';

  const value = (uri || '').toLowerCase();
  if (/\.(jpg|jpeg|png|webp|gif)$/.test(value)) return 'image';
  if (/\.(mp4|mov|m4v|webm)$/.test(value)) return 'video';
  return null;
};

export function FeedScreen({ route, navigation }: any) {
  const { t } = useTheme();
  const [posts, setPosts] = useState<Post[]>(MOCK_POSTS);
  const [lane, setLane] = useState<'foryou' | 'following' | 'nearby'>('foryou');
  const [liked, setLiked] = useState<Record<number, boolean>>({});
  const [commentsByPost, setCommentsByPost] = useState<Record<number, FeedComment[]>>({});
  const [commentVotes, setCommentVotes] = useState<Record<number, -1 | 0 | 1>>({});

  const [composeVisible, setComposeVisible] = useState(false);
  const [composerMode, setComposerMode] = useState<ComposerMode>('post');
  const [selectedActivity, setSelectedActivity] = useState('running');
  const [selectedOutingId, setSelectedOutingId] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const [selectedMedia, setSelectedMedia] = useState<ComposerMedia | null>(null);
  const [isPickingMedia, setIsPickingMedia] = useState(false);

  const [commentVisible, setCommentVisible] = useState(false);
  const [activePostId, setActivePostId] = useState<number | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [replyToCommentId, setReplyToCommentId] = useState<number | null>(null);
  const [commentSort, setCommentSort] = useState<CommentSort>('top');
  const [notice, setNotice] = useState<string | null>(null);

  // Consent modal state (matching OutingsScreen exact flow)
  const [consentVisible, setConsentVisible] = useState(false);
  const [pendingOutingId, setPendingOutingId] = useState<number | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);

  const canMessageUser = useAppStore((s) => s.canMessageUser);
  const requestChat = useAppStore((s) => s.requestChat);
  const getFollowState = useAppStore((s) => s.getFollowState);
  const followUser = useAppStore((s) => s.followUser);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const outingParticipants = useAppStore((s) => s.outingParticipants);
  const profileCity = useAppStore((s) => s.profile.city);
  const outings = useAppStore((s) => s.outings);
  const groups = useAppStore((s) => s.groups);
  const canSeeOuting = useAppStore((s) => s.canSeeOuting);
  const rsvpOuting = useAppStore((s) => s.rsvpOuting);
  const getOutingStatus = useAppStore((s) => s.getOutingStatus);
  const isUserInvited = useAppStore((s) => s.isUserInvited);
  const acceptInvitation = useAppStore((s) => s.acceptInvitation);
  const toggleSavedPost = useAppStore((s) => s.toggleSavedPost);
  const isPostSaved = useAppStore((s) => s.isPostSaved);
  const reportPost = useAppStore((s) => s.reportPost);

  useEffect(() => {
    if (route?.params?.openComposer) {
      setComposeVisible(true);
      navigation.setParams({ openComposer: false });
    }
  }, [navigation, route?.params?.openComposer]);

  const pushNotice = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice(null), 2200);
  };

  const visibleOutings = useMemo(
    () => outings.filter((outing) => canSeeOuting(outing.id, currentUserId)),
    [canSeeOuting, currentUserId, outings],
  );

  const outingOptions = useMemo(
    () => [...visibleOutings].sort((a, b) => `${a.date}-${a.time}`.localeCompare(`${b.date}-${b.time}`)).slice(0, 10),
    [visibleOutings],
  );

  const outingsByActivity = useMemo(() => {
    const map = new Map<string, typeof outings>();
    [...visibleOutings]
      .sort((a, b) => `${a.date}-${a.time}`.localeCompare(`${b.date}-${b.time}`))
      .forEach((outing) => map.set(outing.activity, [...(map.get(outing.activity) || []), outing]));
    return map;
  }, [visibleOutings]);

  const groupsByActivity = useMemo(() => {
    const map = new Map<string, typeof groups>();
    [...groups]
      .sort((a, b) => a.distance - b.distance)
      .forEach((group) => map.set(group.activity, [...(map.get(group.activity) || []), group]));
    return map;
  }, [groups]);

  const discoverPeople = useMemo(
    () => PEOPLE.filter((person) => person.id !== currentUserId).sort((a, b) => a.distance - b.distance).slice(0, 4),
    [currentUserId],
  );

  const peopleByName = useMemo(() => {
    const map = new Map<string, (typeof PEOPLE)[number]>();
    PEOPLE.forEach((person) => map.set(person.name, person));
    return map;
  }, []);

  const currentUser = useMemo(() => PEOPLE.find((person) => person.id === currentUserId), [currentUserId]);

  const visiblePosts = useMemo(() => {
    let list = [...posts];
    if (lane === 'following') {
      const followingNames = PEOPLE.filter(p => getFollowState(p.id) === 'following').map(p => p.name);
      list = list.filter(p => followingNames.includes(p.user) || p.user === currentUser?.name);
      // Chronological (using mock ID as proxy for recentness for now)
      list.sort((a, b) => b.id - a.id);
    } else if (lane === 'nearby') {
      // Sort strictly by geo-proximity
      list = list.filter(p => {
        const author = peopleByName.get(p.user);
        return author ? author.distance <= 15 : false;
      }).sort((a, b) => {
        const dA = peopleByName.get(a.user)?.distance || 99;
        const dB = peopleByName.get(b.user)?.distance || 99;
        return dA - dB;
      });
    } else {
      // For You: Algorithmic relevance blend (approximated by likes density + recency)
      list.sort((a, b) => (b.likes + (b.comments * 2)) - (a.likes + (a.comments * 2)));
    }
    return list;
  }, [posts, lane, getFollowState, peopleByName, currentUser]);

  const resetComposer = () => {
    setComposerMode('post');
    setSelectedActivity('running');
    setSelectedOutingId(null);
    setDraft('');
    setSelectedMedia(null);
  };

  const composerValidationError = useMemo(
    () => getComposerValidationError({
      composerMode,
      draft,
      selectedMediaUri: selectedMedia?.uri,
      selectedMediaKind: selectedMedia?.kind || null,
      selectedOutingId,
    }),
    [composerMode, draft, selectedMedia?.kind, selectedMedia?.uri, selectedOutingId],
  );
  const canPublish = !composerValidationError && !isPickingMedia;

  const submitPost = () => {
    const validationError = composerValidationError;
    if (validationError) {
      pushNotice(validationError);
      return;
    }

    const taggedOuting = composerMode === 'outing' ? visibleOutings.find((outing) => outing.id === selectedOutingId) : null;
    if (composerMode === 'outing' && !taggedOuting) {
      pushNotice('Tagged outing no longer available.');
      return;
    }

    const nextPost: Post = {
      id: Date.now(),
      user: 'You',
      avatar: currentUser?.avatar || 'ME',
      activity: taggedOuting?.activity || selectedActivity,
      time: 'Just now',
      text: draft.trim(),
      likes: 0,
      comments: 0,
      location: profileCity,
      geoTagged: true,
      mediaKind: selectedMedia?.kind,
      mediaUrl: selectedMedia?.uri,
      outingId: taggedOuting?.id,
    };

    LayoutAnimation.configureNext(LayoutAnimation.Presets.spring);
    setPosts((state) => [nextPost, ...state]);
    setComposeVisible(false);
    resetComposer();
    pushNotice('Post published.');
  };

  const setSelectedFromPickerAsset = (asset: PickerAsset) => {
    if (!asset?.uri) {
      pushNotice('No media selected.');
      return;
    }
    const kind = inferMediaKind(asset.type, asset.uri);
    if (!kind) {
      pushNotice('Unsupported media type.');
      return;
    }
    setSelectedMedia({
      uri: asset.uri,
      kind,
      name: asset.fileName,
      mimeType: asset.type,
    });
    pushNotice('Attachment ready.');
  };

  const pickFromLibrary = async () => {
    setIsPickingMedia(true);
    try {
      const result = await launchImageLibrary({
        mediaType: 'mixed',
        quality: 0.8,
        selectionLimit: 1,
      });
      if (result.didCancel) return;
      if (result.errorCode) {
        pushNotice('Could not access gallery. Check permissions.');
        return;
      }
      const asset = result.assets?.[0];
      if (!asset) {
        pushNotice('No media selected.');
        return;
      }
      setSelectedFromPickerAsset(asset);
    } catch {
      pushNotice('Failed to open gallery.');
    } finally {
      setIsPickingMedia(false);
    }
  };

  const openComments = (postId: number) => {
    setActivePostId(postId);
    setCommentDraft('');
    setReplyToCommentId(null);
    setCommentSort('top');
    setCommentVisible(true);
  };

  const toggleCommentVote = (commentId: number, value: -1 | 1) => {
    setCommentVotes((state) => {
      const current = state[commentId] || 0;
      return { ...state, [commentId]: current === value ? 0 : value };
    });
  };

  const submitComment = () => {
    if (!activePostId) return;
    const message = commentDraft.trim();
    if (!message) {
      pushNotice('Write a comment first.');
      return;
    }
    if (message.length > 300) {
      pushNotice('Keep comments under 300 characters.');
      return;
    }

    const newComment: FeedComment = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      parentId: replyToCommentId,
      user: 'You',
      text: message,
      createdAt: Date.now(),
      score: 1,
    };

    setCommentsByPost((state) => ({ ...state, [activePostId]: [...(state[activePostId] || []), newComment] }));
    setPosts((state) => state.map((post) => (post.id === activePostId ? { ...post, comments: post.comments + 1 } : post)));
    setCommentDraft('');
    setReplyToCommentId(null);
    pushNotice('Comment posted.');
  };

  const resolveRelatedOuting = (post: Post) => {
    if (post.outingId) {
      return visibleOutings.find((outing) => outing.id === post.outingId) || null;
    }
    return outingsByActivity.get(post.activity)?.[0] || null;
  };

  const resolveRelatedGroup = (post: Post, relatedOutingId?: number) => {
    if (relatedOutingId) {
      const target = visibleOutings.find((outing) => outing.id === relatedOutingId);
      if (target) return groups.find((group) => group.id === target.groupId) || null;
    }
    return groupsByActivity.get(post.activity)?.[0] || null;
  };

  // Consent flow — exact mirror of OutingsScreen
  const openConsent = (outingId: number) => {
    setPendingOutingId(outingId);
    setConsentChecked(false);
    setConsentVisible(true);
  };

  const confirmAction = () => {
    if (!pendingOutingId || !consentChecked) return;
    const invited = isUserInvited(pendingOutingId, currentUserId);
    const result = invited ? acceptInvitation(pendingOutingId, currentUserId) : rsvpOuting(pendingOutingId, currentUserId);
    setConsentVisible(false);
    setPendingOutingId(null);

    if (result === 'confirmed') pushNotice('Your place is confirmed. You are in!');
    if (result === 'pending') pushNotice('Request sent. Waiting for host approval.');
    if (result === 'full') pushNotice('This outing is currently full.');
    if (result === 'blocked') pushNotice('This outing is private and available only to invited members.');
    if (result === 'already') pushNotice('You are already registered.');
  };

  const getCtaLabel = (outingId: number) => {
    const status = getOutingStatus(outingId, currentUserId);
    if (status === 'confirmed') return '✓ Joined';
    if (status === 'pending') return '⌚ Requested';
    const outing = outings.find((item) => item.id === outingId);
    if (!outing) return 'Join';
    return outing.joinMode === 'host_review' ? 'Request to Join' : 'Join';
  };

  const sharePost = async (post: Post) => {
    try {
      await Share.share({ message: `${post.user}: ${post.text}` });
      pushNotice('Share sheet opened.');
    } catch {
      pushNotice('Could not open share sheet.');
    }
  };

  const openMedia = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      pushNotice('Unable to open this media file.');
    }
  };

  const activeComments = useMemo(
    () => (activePostId ? commentsByPost[activePostId] || [] : []),
    [activePostId, commentsByPost],
  );
  const commentScore = (comment: FeedComment) => comment.score + (commentVotes[comment.id] || 0);

  const sortedActiveComments = useMemo(() => {
    const list = [...activeComments];
    if (commentSort === 'new') return list.sort((a, b) => b.createdAt - a.createdAt);
    return list.sort((a, b) => {
      const scoreDelta = (b.score + (commentVotes[b.id] || 0)) - (a.score + (commentVotes[a.id] || 0));
      if (scoreDelta !== 0) return scoreDelta;
      return b.createdAt - a.createdAt;
    });
  }, [activeComments, commentSort, commentVotes]);

  const sortedChildren = (parentId: number | null) => sortedActiveComments.filter((comment) => comment.parentId === parentId);
  const replyTarget = replyToCommentId ? sortedActiveComments.find((comment) => comment.id === replyToCommentId) : null;

  const renderCommentNode = (comment: FeedComment, depth = 0): React.ReactNode => {
    const vote = commentVotes[comment.id] || 0;
    const children = sortedChildren(comment.id);
    return (
      <View key={comment.id} style={{ marginBottom: 10, marginLeft: Math.min(depth, 4) * 14, borderWidth: 1, borderColor: t.border, backgroundColor: depth % 2 === 0 ? t.surface : t.surfaceHigh, padding: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
          <Syne size={12} style={{ color: t.text }}>{comment.user}</Syne>
          <Sans size={11} color={t.textDim}>{formatCommentTime(comment.createdAt)}</Sans>
        </View>
        <Sans size={13} color={t.textSub} style={{ marginBottom: 8 }}>{comment.text}</Sans>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Pressable onPress={() => toggleCommentVote(comment.id, 1)}><Sans size={12} weight={vote === 1 ? '700' : '400'} color={vote === 1 ? t.text : t.textMute}>▲</Sans></Pressable>
          <Sans size={12} weight="700" color={t.textSub}>{commentScore(comment)}</Sans>
          <Pressable onPress={() => toggleCommentVote(comment.id, -1)}><Sans size={12} weight={vote === -1 ? '700' : '400'} color={vote === -1 ? t.text : t.textMute}>▼</Sans></Pressable>
          <Pressable onPress={() => setReplyToCommentId(comment.id)}><Sans size={12} color={t.textMute}>Reply</Sans></Pressable>
        </View>
        {children.map((child) => renderCommentNode(child, depth + 1))}
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header wordmark />
      
      <View style={{ flexDirection: 'row', paddingHorizontal: sp.lg, paddingTop: sp.md, borderBottomWidth: 1, borderBottomColor: t.border }}>
        {(['following', 'foryou', 'nearby'] as const).map((l) => (
          <Pressable key={l} onPress={() => setLane(l)} style={{ flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: lane === l ? t.text : 'transparent' }}>
            <Syne size={13} style={{ color: lane === l ? t.text : t.textMute }}>
              {l === 'foryou' ? 'For You' : l === 'following' ? 'Following' : 'Nearby'}
            </Syne>
          </Pressable>
        ))}
      </View>

      <ScrollView contentContainerStyle={{ padding: sp.lg, paddingBottom: 120 }}>
        {/* Inline Compose Strip */}
        <Pressable onPress={() => setComposeVisible(true)} style={{ marginBottom: sp.lg, borderWidth: 2, borderColor: t.border, backgroundColor: t.surface, padding: sp.md, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 36, height: 36, backgroundColor: t.surfaceHigh, borderWidth: 2, borderColor: t.border, alignItems: 'center', justifyContent: 'center' }}>
            <Syne size={11} style={{ color: t.text }}>{currentUser?.avatar || 'ME'}</Syne>
          </View>
          <Sans size={14} color={t.textDim}>What's happening out there?</Sans>
        </Pressable>

        <View style={{ marginBottom: sp.md }}>
          {visiblePosts.map((post, index) => {
            const isLiked = liked[post.id];
            const saved = isPostSaved(post.id);
            const author = peopleByName.get(post.user);
            const relatedOuting = resolveRelatedOuting(post);
            const relatedGroup = resolveRelatedGroup(post, relatedOuting?.id);
            const canOpenAuthor = !!author && author.id !== currentUserId;

            return (
              <FadeInUp key={post.id} delay={index * 80}>
                <NeoCard style={{ marginBottom: sp.md }}>
                  <Pressable
                    onPress={() => {
                      if (canOpenAuthor && author) navigation.navigate('UserDetails', { userId: author.id });
                    }}
                    disabled={!canOpenAuthor}
                    style={{ padding: sp.md, borderBottomWidth: 1, borderBottomColor: t.border, flexDirection: 'row', gap: 12, alignItems: 'center' }}
                  >
                    <View style={{ width: 40, height: 40, backgroundColor: t.surfaceHigh, borderWidth: 2, borderColor: t.border, alignItems: 'center', justifyContent: 'center' }}>
                      <Syne size={12} style={{ color: t.text }}>{post.avatar}</Syne>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Syne size={14} style={{ color: t.text, marginBottom: 3 }}>{post.user}</Syne>
                      <View style={{ flexDirection: 'row', gap: sp.sm, alignItems: 'center', flexWrap: 'wrap' }}>
                        <Sans size={11} color={t.textDim}>{post.time}</Sans>
                        <ActTag id={post.activity} />
                      </View>
                    </View>
                  </Pressable>

                  <View style={{ padding: sp.md, borderBottomWidth: 1, borderBottomColor: t.border }}>
                    <Sans size={14} color={t.textSub} style={{ lineHeight: 22 }}>{post.text}</Sans>
                    {post.location ? (
                      <View style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <View style={{ borderWidth: 1, borderColor: t.border, backgroundColor: t.surfaceHigh, paddingHorizontal: 6, paddingVertical: 3 }}>
                          <Sans size={10} weight="700" color={t.textSub}>Location:</Sans>
                        </View>
                        <Sans size={12} color={t.textMute}>{post.location}</Sans>
                      </View>
                    ) : null}
                  </View>

                  {/* Media Block */}
                  {post.mediaUrl ? (
                    <Pressable
                      onPress={() => void openMedia(post.mediaUrl!)}
                      style={{ padding: sp.md, borderBottomWidth: 1, borderBottomColor: t.border, backgroundColor: t.surface, gap: 8 }}
                    >
                      <Sans size={11} weight="700" color={t.textSub}>
                        {post.mediaKind === 'video' ? 'Video attachment' : 'Photo attachment'}
                      </Sans>
                      {post.mediaKind === 'image' ? (
                        <Image source={{ uri: post.mediaUrl }} style={{ width: '100%', height: 190, borderWidth: 1, borderColor: t.border, backgroundColor: t.surfaceHigh }} resizeMode="cover" />
                      ) : (
                        <View style={{ borderWidth: 1, borderColor: t.border, backgroundColor: t.surfaceHigh, paddingVertical: 18, alignItems: 'center' }}>
                          <Sans size={18}>▶</Sans>
                          <Sans size={11} color={t.textSub}>Tap to open video</Sans>
                        </View>
                      )}
                      <Sans size={11} color={t.textDim}>Tap to open attachment</Sans>
                    </Pressable>
                  ) : null}

                  {/* Tagged Outing Block (Beautiful nested card) */}
                  {relatedOuting ? (
                    <View style={{ borderBottomWidth: 1, borderBottomColor: t.border, backgroundColor: t.surface }}>
                      <View style={{ padding: sp.md, borderBottomWidth: 1, borderBottomColor: t.border, gap: 6 }}>
                        <Sans size={11} weight="700" color={t.textMute} style={{ textTransform: 'uppercase', letterSpacing: 0.8 }}>Tagged Outing</Sans>
                        <Syne size={14} style={{ color: t.text }}>{relatedOuting.title}</Syne>
                        <Sans size={12} color={t.textSub}>{relatedOuting.date} · {relatedOuting.time} · {relatedOuting.location}</Sans>
                      </View>
                      <View style={{ paddingHorizontal: sp.md, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: t.border }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                          {(() => {
                            const participantMap = outingParticipants[relatedOuting.id] || {};
                            const confirmedIds = Object.entries(participantMap)
                              .filter(([, status]) => status === 'confirmed')
                              .map(([id]) => Number(id));
                            return confirmedIds.slice(0, 3).map((id, i) => {
                              const p = PEOPLE.find(x => x.id === id);
                              return p ? (
                                <View key={p.id} style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: t.surfaceHigh, borderWidth: 1, borderColor: t.bg, marginLeft: i > 0 ? -8 : 0, alignItems: 'center', justifyContent: 'center', zIndex: 10 - i }}>
                                  <Sans size={9} weight="700" color={t.text}>{p.avatar}</Sans>
                                </View>
                              ) : null;
                            });
                          })()}
                          <Sans size={12} color={t.textMute} style={{ marginLeft: 8 }}>
                            {relatedOuting.attendees > 0 ? `${relatedOuting.attendees} going` : 'Be the first'}
                          </Sans>
                        </View>
                        <Sans size={12} weight="600" color={t.textSub}>
                          {relatedOuting.max - relatedOuting.attendees} spots left
                        </Sans>
                      </View>
                      <View style={{ flexDirection: 'row', gap: sp.sm, padding: sp.md, backgroundColor: t.surfaceHigh }}>
                        {(() => {
                           const ctaLabel = getCtaLabel(relatedOuting.id);
                           const disabled = ctaLabel === '✓ Joined' || ctaLabel === '⌚ Requested';
                           return (
                             <NeoBtn
                               full
                               small
                               invert={disabled}
                               disabled={disabled}
                               onPress={() => openConsent(relatedOuting.id)}
                               style={{ flex: 1 }}
                             >
                               {ctaLabel}
                             </NeoBtn>
                           );
                        })()}
                      </View>
                    </View>
                  ) : null}

                  {/* Fallback Legacy Group (to be safe if they tag a group) */}
                  {relatedGroup && !relatedOuting ? (
                    <View style={{ padding: sp.md, borderBottomWidth: 1, borderBottomColor: t.border }}>
                       <NeoBtn full small onPress={() => navigation.navigate('GroupDetails', { groupId: relatedGroup.id })} style={{ flex: 1 }}>
                         View Group
                       </NeoBtn>
                    </View>
                  ) : null}

                  <View style={{ paddingHorizontal: sp.md, paddingVertical: 10, flexDirection: 'row', gap: sp.md, flexWrap: 'wrap' }}>
                    <Pressable onPress={() => { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setLiked((state) => ({ ...state, [post.id]: !state[post.id] })); }}>
                      <Sans size={13} weight={isLiked ? '700' : '400'} color={isLiked ? t.text : t.textMute}>{isLiked ? '♥' : '♡'} {post.likes + (isLiked ? 1 : 0)}</Sans>
                    </Pressable>
                    <Pressable onPress={() => openComments(post.id)}><Sans size={13} color={t.textMute}>💬 {post.comments}</Sans></Pressable>
                    <Pressable onPress={() => void sharePost(post)}><Sans size={13} color={t.textMute}>↗ Share</Sans></Pressable>
                    <Pressable onPress={() => { const next = toggleSavedPost(post.id); pushNotice(next ? 'Saved.' : 'Removed from saved.'); }}>
                      <Sans size={13} color={saved ? t.text : t.textMute}>{saved ? '★ Saved' : '☆ Save'}</Sans>
                    </Pressable>
                    <Pressable onPress={() => { reportPost(post.id); pushNotice('Post reported.'); }}><Sans size={13} color={t.textMute}>⚑ Report</Sans></Pressable>
                  </View>
                </NeoCard>
              </FadeInUp>
            );
          })}
        </View>

        <View style={{ marginBottom: sp.md }}>
          <Syne size={12} style={{ color: t.textMute, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>Discover People</Syne>
          {discoverPeople.map((person) => {
            const followState = getFollowState(person.id);
            const canMessage = canMessageUser(person.id);
            return (
              <NeoCard key={person.id} style={{ marginBottom: sp.md }}>
                <Pressable onPress={() => navigation.navigate('UserDetails', { userId: person.id })}>
                  <View style={{ padding: sp.md, borderBottomWidth: 1, borderBottomColor: t.border, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                    <View style={{ width: 48, height: 48, backgroundColor: t.surfaceHigh, borderWidth: 2, borderColor: t.border, alignItems: 'center', justifyContent: 'center' }}>
                      <Syne size={15} style={{ color: t.text }}>{person.avatar}</Syne>
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 5, flexWrap: 'wrap' }}>
                        <Syne size={15} style={{ color: t.text }}>{person.name}</Syne>
                        {person.verified ? <TrustedBadge /> : null}
                      </View>
                      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                        <SkillTag level={person.skill} />
                        <PtsTag pts={person.points} />
                        <Sans size={10} color={t.textDim}>{person.sessions} sessions · {person.activities.slice(0, 2).map(a => ACTIVITIES.find(x => x.id === a)?.emoji).join(' ')}</Sans>
                      </View>
                    </View>
                  </View>
                </Pressable>
                <View style={{ paddingHorizontal: sp.md, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: t.border, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {person.activities.slice(0, 3).map((activityId) => <ActTag key={activityId} id={activityId} />)}
                </View>
                <View style={{ flexDirection: 'row' }}>
                  <Pressable onPress={() => navigation.navigate('UserDetails', { userId: person.id })} style={{ flex: 1, backgroundColor: t.surface, paddingVertical: 13, alignItems: 'center', borderRightWidth: 2, borderRightColor: t.border }}>
                    <Syne size={11} style={{ color: t.text }}>View Profile</Syne>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      if (canMessage) return navigateToChatThread(navigation, person.id);
                      const status = requestChat(person.id);
                      if (status === 'requested') pushNotice('Chat request sent.');
                      if (status === 'already') pushNotice('Chat request already sent.');
                      if (status === 'blocked') pushNotice('Cannot send chat request to this user.');
                      if (status === 'self') pushNotice('You cannot chat with yourself.');
                      if (status === 'not_required') navigateToChatThread(navigation, person.id);
                    }}
                    style={{ flex: 1, backgroundColor: t.text, paddingVertical: 13, alignItems: 'center', borderRightWidth: 2, borderRightColor: t.border }}
                  >
                    <Syne size={11} style={{ color: t.bg }}>{canMessage ? 'Message' : 'Request Chat'}</Syne>
                  </Pressable>
                  <Pressable onPress={() => { const state = followUser(person.id); pushNotice(state === 'already' ? 'Already connected.' : state === 'requested' ? 'Follow request sent.' : 'Now following.'); }} style={{ backgroundColor: t.surfaceHigh, paddingVertical: 13, paddingHorizontal: 14, justifyContent: 'center' }}>
                    <Syne size={11} style={{ color: t.textMute }}>{followState === 'following' ? 'Following' : followState === 'requested' ? 'Requested' : 'Follow'}</Syne>
                  </Pressable>
                </View>
              </NeoCard>
            );
          })}
        </View>
      </ScrollView>

      <Modal visible={composeVisible} transparent animationType="slide" onRequestClose={() => { setComposeVisible(false); resetComposer(); }}>
        <View style={{ flex: 1, backgroundColor: t.bg }}>
          {/* Header */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border }}>
            <Pressable onPress={() => { setComposeVisible(false); resetComposer(); }} style={{ padding: 8 }}><Syne size={15} style={{ color: t.text }}>Cancel</Syne></Pressable>
            <Sans size={14} weight="700" color={t.textMute} style={{ textTransform: 'uppercase', letterSpacing: 1.1 }}>Create Post</Sans>
            <NeoBtn small onPress={submitPost} disabled={!canPublish}>Publish</NeoBtn>
          </View>

          {/* Validation Notice */}
          {composerValidationError ? (
            <View style={{ backgroundColor: t.surfaceHigh, paddingHorizontal: sp.lg, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: t.border }}>
              <Sans size={12} weight="600" color={t.danger}>{composerValidationError}</Sans>
            </View>
          ) : null}

          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: sp.lg, paddingBottom: 160 }}>
            {/* Input Area */}
            <View style={{ flexDirection: 'row', gap: 12, marginBottom: sp.lg }}>
              <View style={{ width: 44, height: 44, backgroundColor: t.surfaceHigh, borderWidth: 2, borderColor: t.border, alignItems: 'center', justifyContent: 'center' }}>
                <Syne size={13} style={{ color: t.text }}>{currentUser?.avatar || 'ME'}</Syne>
              </View>
              <TextInput
                autoFocus
                value={draft}
                onChangeText={setDraft}
                placeholder={composerMode === 'outing' ? 'Add context for this outing (optional)...' : "What's happening out there?"}
                placeholderTextColor={t.textDim}
                multiline
                maxLength={500}
                style={{ flex: 1, color: t.text, fontFamily: 'DMSans_400Regular', fontSize: 16, minHeight: 80, paddingTop: 4 }}
              />
            </View>

            {/* Tagged Outing Preview */}
            {selectedOutingId ? (() => {
               const outing = visibleOutings.find(o => o.id === selectedOutingId);
               return outing ? (
                <View style={{ borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, padding: sp.md, marginBottom: sp.md }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                     <Sans size={11} weight="700" color={t.textMute} style={{ textTransform: 'uppercase', letterSpacing: 0.8 }}>Tagged Outing</Sans>
                     <Pressable onPress={() => { setSelectedOutingId(null); setComposerMode('post'); }} style={{ paddingHorizontal: 6 }}><Sans size={11} weight="700" color={t.textMute}>Remove</Sans></Pressable>
                  </View>
                  <Syne size={15} style={{ color: t.text, marginBottom: 2 }}>{outing.title}</Syne>
                  <Sans size={12} color={t.textSub}>{outing.date} · {outing.time} · {outing.location}</Sans>
                </View>
               ) : null;
            })() : null}

            {/* Attached Media Preview */}
            {selectedMedia?.uri ? (
              <View style={{ borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, marginBottom: sp.md }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: sp.sm, borderBottomWidth: 1, borderBottomColor: t.border }}>
                  <Sans size={11} weight="700" color={t.textMute} style={{ textTransform: 'uppercase', letterSpacing: 0.8, marginLeft: 4 }}>Attachment</Sans>
                  <Pressable onPress={() => setSelectedMedia(null)} style={{ paddingHorizontal: 6 }}><Sans size={11} weight="700" color={t.textMute}>Remove</Sans></Pressable>
                </View>
                {selectedMedia.kind === 'image' ? (
                  <Image source={{ uri: selectedMedia.uri }} style={{ width: '100%', height: 220 }} resizeMode="cover" />
                ) : (
                  <View style={{ paddingVertical: 40, alignItems: 'center', backgroundColor: t.surfaceHigh }}>
                    <Sans size={24} style={{ marginBottom: 8 }}>▶</Sans>
                    <Sans size={12} color={t.textSub}>Video ready to post</Sans>
                  </View>
                )}
              </View>
            ) : null}
            
            <Sans size={11} color={t.textDim} style={{ textAlign: 'right' }}>{draft.length}/500</Sans>
          </ScrollView>

          {/* Bottom Action Bar */}
          <View style={{ borderTopWidth: 1, borderTopColor: t.border, backgroundColor: t.bg }}>
            {/* Expanded Pickers (Rendered above buttons) */}
            {composerMode !== 'outing' && !selectedOutingId ? (
              <View style={{ paddingHorizontal: sp.md, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.surfaceHigh }}>
                <Sans size={10} weight="700" color={t.textMute} style={{ textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 8, marginLeft: 4 }}>Focus Activity</Sans>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={{ flexDirection: 'row', gap: 8, paddingRight: 20 }}>
                    {ACTIVITIES.map((activity) => {
                      const active = selectedActivity === activity.id;
                      return (
                        <Pressable key={activity.id} onPress={() => setSelectedActivity(activity.id)} style={{ borderWidth: 1, borderColor: active ? t.text : t.border, backgroundColor: active ? t.surfaceHigh : t.surface, paddingHorizontal: 12, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 20 }}>
                          <Sans size={13}>{activity.emoji}</Sans>
                          <Sans size={12} weight={active ? '700' : '500'} color={t.textSub}>{activity.label}</Sans>
                        </Pressable>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>
            ) : null}

            {composerMode === 'outing' && !selectedOutingId ? (
              <View style={{ paddingHorizontal: sp.md, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.surfaceHigh }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <Sans size={10} weight="700" color={t.textMute} style={{ textTransform: 'uppercase', letterSpacing: 0.8, marginLeft: 4 }}>Select Outing To Tag</Sans>
                  <Pressable onPress={() => setComposerMode('post')}><Sans size={10} weight="700" color={t.textMute}>Close</Sans></Pressable>
                </View>
                {outingOptions.length === 0 ? (
                  <View style={{ padding: sp.md, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border }}>
                    <Sans size={12} color={t.textDim}>No visible outings available.</Sans>
                  </View>
                ) : (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={{ flexDirection: 'row', gap: 10, paddingRight: 20 }}>
                      {outingOptions.map((outing) => (
                        <Pressable key={outing.id} onPress={() => { setSelectedOutingId(outing.id); }} style={{ width: 180, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, padding: 12 }}>
                          <Syne size={13} style={{ color: t.text, marginBottom: 4 }} numberOfLines={1}>{outing.title}</Syne>
                          <Sans size={11} color={t.textSub} numberOfLines={1}>{outing.date} · {outing.time}</Sans>
                        </Pressable>
                      ))}
                    </View>
                  </ScrollView>
                )}
              </View>
            ) : null}

            {/* Core Action Buttons */}
            <View style={{ flexDirection: 'row', padding: sp.md, gap: 12, backgroundColor: t.surface }}>
              <Pressable onPress={() => void pickFromLibrary()} style={{ height: 40, paddingHorizontal: 16, backgroundColor: t.surfaceHigh, borderWidth: 1, borderColor: t.border, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Syne size={14} style={{ color: isPickingMedia ? '⏳' : '📷' }}>{isPickingMedia ? '⏳' : '📷'}</Syne>
                <Sans size={13} weight="600" color={t.text}>Media</Sans>
              </Pressable>
              
              {!selectedOutingId ? (
                <Pressable onPress={() => setComposerMode('outing')} style={{ height: 40, paddingHorizontal: 16, backgroundColor: composerMode === 'outing' ? t.text : t.surfaceHigh, borderWidth: 1, borderColor: composerMode === 'outing' ? t.text : t.border, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Syne size={14} style={{ color: composerMode === 'outing' ? t.bg : t.text }}>📅</Syne>
                  <Sans size={13} weight="600" color={composerMode === 'outing' ? t.bg : t.text}>Tag Outing</Sans>
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={commentVisible} transparent animationType="slide" onRequestClose={() => setCommentVisible(false)}>
        <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: 48 }}>
          <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border, gap: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Syne size={16} style={{ color: t.text }}>Comments</Syne>
              <Pressable onPress={() => setCommentVisible(false)} style={{ padding: 8 }}><Sans size={12} weight="700" color={t.text}>Close</Sans></Pressable>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['top', 'new'] as CommentSort[]).map((mode) => {
                const active = commentSort === mode;
                return (
                  <Pressable key={mode} onPress={() => setCommentSort(mode)} style={{ borderWidth: 1, borderColor: active ? t.text : t.border, backgroundColor: active ? t.text : t.surface, paddingHorizontal: 10, paddingVertical: 6 }}>
                    <Sans size={11} weight="700" color={active ? t.bg : t.textSub}>{mode === 'top' ? 'Top' : 'New'}</Sans>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <ScrollView contentContainerStyle={{ padding: sp.lg, paddingBottom: 140 }}>
            {sortedChildren(null).length === 0 ? <Sans size={13} color={t.textDim}>No comments yet. Start the thread.</Sans> : null}
            {sortedChildren(null).map((comment) => renderCommentNode(comment))}
          </ScrollView>

          <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, borderTopWidth: 2, borderTopColor: t.border, backgroundColor: t.bg, padding: sp.md, gap: 8 }}>
            {replyTarget ? (
              <View style={{ backgroundColor: t.surfaceHigh, borderWidth: 1, borderColor: t.border, paddingHorizontal: 10, paddingVertical: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Sans size={11} color={t.textSub}>Replying to {replyTarget.user}</Sans>
                <Pressable onPress={() => setReplyToCommentId(null)}><Sans size={11} weight="700" color={t.textMute}>Clear</Sans></Pressable>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={commentDraft}
                onChangeText={setCommentDraft}
                placeholder={replyTarget ? `Reply to ${replyTarget.user}...` : 'Write a comment...'}
                placeholderTextColor={t.textDim}
                maxLength={300}
                multiline
                style={{ flex: 1, borderWidth: 2, borderColor: t.border, backgroundColor: t.surface, color: t.text, fontFamily: 'DMSans_400Regular', paddingHorizontal: 12, paddingVertical: 10, minHeight: 44 }}
              />
              <NeoBtn small invert onPress={submitComment}>Send</NeoBtn>
            </View>
          </View>
        </View>
      </Modal>

      {/* Consent Modal — exact mirror of OutingsScreen */}
      <Modal visible={consentVisible} transparent animationType="fade" onRequestClose={() => setConsentVisible(false)}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'center', padding: sp.lg }}>
          <View style={{ backgroundColor: t.bg, borderWidth: 2, borderColor: t.border }}>
            <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border }}>
              <Syne size={18} style={{ color: t.text, marginBottom: 8 }}>Confirm Participation</Syne>
              <Sans size={13} color={t.textSub} style={{ lineHeight: 20 }}>
                Please confirm your participation details to complete this request.
              </Sans>
            </View>
            <View style={{ padding: sp.lg }}>
              <Pressable onPress={() => setConsentChecked((v) => !v)} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: sp.lg }}>
                <View style={{ width: 22, height: 22, borderWidth: 2, borderColor: t.border, backgroundColor: consentChecked ? t.text : t.surface, alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
                  {consentChecked ? <Text style={{ color: t.bg, fontSize: 14 }}>✓</Text> : null}
                </View>
                <Sans size={13} color={t.textSub} style={{ flex: 1, lineHeight: 20 }}>
                  I understand the group guidelines and consent to the participation terms.
                </Sans>
              </Pressable>
              <View style={{ flexDirection: 'row', gap: sp.sm }}>
                <NeoBtn full small onPress={() => setConsentVisible(false)} style={{ flex: 1 }}>Cancel</NeoBtn>
                <NeoBtn full small invert onPress={confirmAction} disabled={!consentChecked} style={{ flex: 1 }}>
                  Confirm
                </NeoBtn>
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {notice ? (
        <View style={{ position: 'absolute', left: sp.lg, right: sp.lg, bottom: 90, backgroundColor: t.text, borderWidth: 2, borderColor: t.text, padding: 12 }}>
          <Sans size={12} color={t.bg}>{notice}</Sans>
        </View>
      ) : null}
    </View>
  );
}

