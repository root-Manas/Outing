import { shareContent } from '../services/shareContent';
import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { Alert, FlatList, Image, LayoutAnimation, Modal, Pressable, ScrollView, Text, TextInput, View, ViewToken } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useActivityCatalog } from '../services/activityService';
import { ActivityBubblePicker } from '../components/ActivityBubblePicker';
import { NeoBtn } from '../components/NeoBtn';
import { Header } from '../components/Header';
import { Syne, Sans } from '../components/Wordmark';
import { ActTag } from '../components/Tags';
import { useAppStore, FeedComment, Post, stableUserIdFromUuid } from '../store/appStore';
import { joinOuting, useOutingInvitations } from '../services/outingAttendance';
import { uploadMedia } from '../services/uploadService';
import { recordLocalTiming } from '../services/localMetrics';
import { Validation } from '../services/validation';
import { launchImageLibrary } from 'react-native-image-picker';
import { ComposerMediaKind, ComposerMode, getComposerValidationError } from './feedComposerValidation';
import { checkMediaPermissionSilent, requestMediaPermissionOS } from '../services/permissionService';
import { PermissionGate } from '../components/PermissionGate';
import Video from 'react-native-video';
import { useIsFocused } from '@react-navigation/native';

type CommentSort = 'top' | 'new';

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

/* ═══════════════════════════════════════════════════════════════════════ */
/*  CRED-style Feed Screen                                                */
/* ═══════════════════════════════════════════════════════════════════════ */
export function FeedScreen({ route, navigation }: any) {
  const activityCatalog = useActivityCatalog();
  const { t } = useTheme();
  const isFocused = useIsFocused();

  /* ── Store ─────────────────────────────────────────── */
  const posts = useAppStore((s) => s.posts);
  const likePost = useAppStore((s) => s.likePost);
  const createPost = useAppStore((s) => s.createPost);
  const addComment = useAppStore((s) => s.addComment);
  const fetchPostComments = useAppStore((s) => s.fetchPostComments);
  const toggleCommentVoteStore = useAppStore((s) => s.toggleCommentVote);
  const liked = useAppStore((s) => s.likedPosts);
  const commentsByPost = useAppStore((s) => s.commentsByPost);
  const commentVotes = useAppStore((s) => s.commentVotes);
  const session = useAppStore((s) => s.session);

  const currentUserId = useAppStore((s) => s.currentUserId);
  const outingParticipants = useAppStore((s) => s.outingParticipants);
  const profileCity = useAppStore((s) => s.profile.city);
  const outings = useAppStore((s) => s.outings);
  const invitations = useOutingInvitations();
  const rsvpOuting = useAppStore((s) => s.rsvpOuting);
  const getOutingStatus = useAppStore((s) => s.getOutingStatus);
  const isUserInvited = useAppStore((s) => s.isUserInvited);
  const acceptInvitation = useAppStore((s) => s.acceptInvitation);
  const toggleSavedPost = useAppStore((s) => s.toggleSavedPost);
  const savedPosts = useAppStore((s) => s.savedPosts);

  /* ── Local state ───────────────────────────────────── */
  const [composeVisible, setComposeVisible] = useState(false);
  const composerOpenedAt = useRef(0);
  useEffect(() => {
    composerOpenedAt.current = composeVisible ? Date.now() : 0;
  }, [composeVisible]);
  const [composerMode, setComposerMode] = useState<ComposerMode>('post');
  const [selectedActivity, setSelectedActivity] = useState('running');
  const [selectedOutingId, setSelectedOutingId] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const [selectedMedia, setSelectedMedia] = useState<ComposerMedia | null>(null);
  const [isPickingMedia, setIsPickingMedia] = useState(false);
  const [showFeedActivityPicker, setShowFeedActivityPicker] = useState(false);

  const [commentVisible, setCommentVisible] = useState(false);
  const [activePostId, setActivePostId] = useState<number | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [replyToCommentId, setReplyToCommentId] = useState<number | null>(null);
  const [commentSort, setCommentSort] = useState<CommentSort>('top');
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [mediaGateVisible, setMediaGateVisible] = useState(false);
  const [mediaGateSettings, setMediaGateSettings] = useState(false);
  const shouldShowPermissionPrompt = useAppStore((s) => s.shouldShowPermissionPrompt);
  const setPermissionGranted = useAppStore((s) => s.setPermissionGranted);
  const setPermissionDenied = useAppStore((s) => s.setPermissionDenied);

  const [consentVisible, setConsentVisible] = useState(false);
  const [pendingOutingId, setPendingOutingId] = useState<number | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);
  const [activeVideoPostId, setActiveVideoPostId] = useState<number | null>(null);
  const [videoMutedByPost, setVideoMutedByPost] = useState<Record<number, boolean>>({});

  const fetchFeed = useAppStore((s) => s.fetchFeed);
  const syncBackendData = useAppStore((s) => s.syncBackendData);

  const isBackendReady = true;

  /* ── Effects ───────────────────────────────────────── */
  useEffect(() => {
    if (isBackendReady) fetchFeed();
  }, [fetchFeed, isBackendReady]);

  useEffect(() => {
    if (route?.params?.openComposer) {
      setComposeVisible(true);
      navigation.setParams({ openComposer: false });
    }
  }, [navigation, route?.params?.openComposer]);

  /* ── Helpers ───────────────────────────────────────── */
  const pushNotice = useCallback((text: string) => {
    setNotice(text);
    setTimeout(() => setNotice(null), 2200);
  }, []);

  const visibleOutings = useMemo(
    () => outings.filter((outing) => (
      outing.visibility === 'public' || outing.createdBy === currentUserId ||
      outingParticipants[outing.id]?.[currentUserId] === 'confirmed' ||
      (session?.user?.id ? invitations.has(outing.id) : outing.invitedUserIds.includes(currentUserId))
    )),
    [currentUserId, invitations, outingParticipants, outings, session?.user?.id],
  );

  const outingOptions = useMemo(
    () => [...visibleOutings].sort((a, b) => `${a.date}-${a.time}`.localeCompare(`${b.date}-${b.time}`)).slice(0, 10),
    [visibleOutings],
  );

  const profile = useAppStore((s) => s.profile);

  // get_feed_v1 orders by interest, proximity, engagement and freshness.
  const visiblePosts = posts;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await syncBackendData({ force: true });
      await fetchFeed(undefined, undefined, { force: true });
    } finally {
      setRefreshing(false);
    }
  }, [fetchFeed, syncBackendData]);

  /* ── Composer logic ────────────────────────────────── */
  const resetComposer = () => { setComposerMode('post'); setSelectedActivity('running'); setSelectedOutingId(null); setDraft(''); setSelectedMedia(null); };

  const composerValidationError = useMemo(
    () => getComposerValidationError({ composerMode, draft, selectedMediaUri: selectedMedia?.uri, selectedMediaKind: selectedMedia?.kind || null, selectedOutingId }),
    [composerMode, draft, selectedMedia?.kind, selectedMedia?.uri, selectedOutingId],
  );
  const canPublish = !composerValidationError && !isPickingMedia;

  const [isPublishing, setIsPublishing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const getCropPicker = () => {
    try {
      return require('react-native-image-crop-picker').default;
    } catch {
      return null;
    }
  };

  const submitPost = async () => {
    if (composerValidationError) { pushNotice(composerValidationError); return; }
    const taggedOuting = composerMode === 'outing' ? visibleOutings.find((o) => o.id === selectedOutingId) : null;
    if (composerMode === 'outing' && !taggedOuting) { pushNotice('Tagged outing no longer available.'); return; }
    
    setIsPublishing(true);
    let uploadedUrl = selectedMedia?.uri;

    if (selectedMedia?.uri && !selectedMedia.uri.startsWith('http')) {
      const result = await uploadMedia(
        selectedMedia.uri,
        undefined,
        'posts',
        { fileName: selectedMedia.name, mimeType: selectedMedia.mimeType },
      );
      if (result.success) {
        uploadedUrl = result.url;
      } else {
        if (__DEV__ && result.debugError) {
          console.warn('Post upload debug:', result.debugError);
        }
        pushNotice(result.error || 'We could not upload your media right now.');
        setIsPublishing(false);
        return;
      }
    }

    const nextPost: Post = {
      id: Date.now(), user: 'You', avatar: profile.initials || 'ME',
      authorUserId: session?.user?.id,
      avatarUrl: profile.avatarUrl || undefined,
      activity: taggedOuting?.activity || selectedActivity, time: 'Just now', text: draft.trim(),
      likes: 0, comments: 0, location: profileCity, geoTagged: true,
      mediaKind: selectedMedia?.kind, mediaUrl: uploadedUrl, outingId: taggedOuting?.id,
    };
    
    const published = await createPost(nextPost);
    setIsPublishing(false);
    if (!published) {
      pushNotice('Could not publish the post. Your draft is still here.');
      return;
    }
    if (composerOpenedAt.current) recordLocalTiming(session?.user?.id, 'composePost', Date.now() - composerOpenedAt.current);
    setComposeVisible(false);
    resetComposer();
    pushNotice('Published.');
  };

  const pickFromLibrary = async () => {
    // 1. Check if already granted silently
    const currentStatus = await checkMediaPermissionSilent();
    if (currentStatus === 'granted') {
      setPermissionGranted('media');
      await doPickFromLibrary();
      return;
    }
    // 2. Show gate if we should prompt
    if (shouldShowPermissionPrompt('media')) {
      setMediaGateSettings(false);
      setMediaGateVisible(true);
      return;
    }
    // 3. Cooldown active — try OS request directly
    const result = await requestMediaPermissionOS();
    if (result === 'granted') {
      setPermissionGranted('media');
      await doPickFromLibrary();
    } else {
      pushNotice('Media access is required to add photos or videos.');
    }
  };

  const handleMediaGateAllow = async () => {
    setMediaGateVisible(false);
    const result = await requestMediaPermissionOS();
    if (result === 'granted') {
      setPermissionGranted('media');
      await doPickFromLibrary();
    } else if (result === 'blocked') {
      setPermissionDenied('media');
      setMediaGateSettings(true);
      setMediaGateVisible(true);
    } else {
      setPermissionDenied('media');
    }
  };

  const handleMediaGateDeny = () => {
    setMediaGateVisible(false);
    setPermissionDenied('media');
  };

  const doPickFromLibrary = async () => {
    const CropPicker = getCropPicker();

    const pickPhotoWithCrop = async () => {
      setIsPickingMedia(true);
      try {
        if (CropPicker) {
          const image: any = await CropPicker.openPicker({
            mediaType: 'photo',
            cropping: true,
            width: 1600,
            height: 1600,
            compressImageQuality: 0.85,
          });
          const uri = image?.path ? (image.path.startsWith('file://') ? image.path : `file://${image.path}`) : '';
          if (!uri) { pushNotice('No media selected.'); return; }
          setSelectedMedia({
            uri,
            kind: 'image',
            name: image?.filename || image?.path?.split('/').pop(),
            mimeType: image?.mime || 'image/jpeg',
          });
        } else {
          const result = await launchImageLibrary({ mediaType: 'photo', selectionLimit: 1, maxWidth: 1600, maxHeight: 1600, quality: 0.8, includeBase64: false, assetRepresentationMode: 'compatible' });
          if (result.didCancel) return;
          const asset = result.assets?.[0];
          if (!asset?.uri) { pushNotice('No media selected.'); return; }
          setSelectedMedia({
            uri: asset.uri,
            kind: 'image',
            name: asset.fileName,
            mimeType: asset.type || 'image/jpeg',
          });
        }
        pushNotice('Image cropped and attached.');
      } catch (error: any) {
        if (error?.code !== 'E_PICKER_CANCELLED') {
          pushNotice('Unable to open image editor right now.');
        }
      } finally {
        setIsPickingMedia(false);
      }
    };

    const pickVideo = async () => {
      setIsPickingMedia(true);
      try {
        if (CropPicker) {
          const video: any = await CropPicker.openPicker({
            mediaType: 'video',
            compressVideoPreset: 'MediumQuality',
          });
          const uri = video?.path ? (video.path.startsWith('file://') ? video.path : `file://${video.path}`) : '';
          if (!uri) { pushNotice('No media selected.'); return; }
          setSelectedMedia({
            uri,
            kind: 'video',
            name: video?.filename || video?.path?.split('/').pop(),
            mimeType: video?.mime || 'video/mp4',
          });
        } else {
          const result = await launchImageLibrary({ mediaType: 'video', selectionLimit: 1, quality: 0.8, includeBase64: false });
          if (result.didCancel) return;
          const asset = result.assets?.[0];
          if (!asset?.uri) { pushNotice('No media selected.'); return; }
          setSelectedMedia({
            uri: asset.uri,
            kind: 'video',
            name: asset.fileName,
            mimeType: asset.type || 'video/mp4',
          });
        }
        pushNotice('Video attached.');
      } catch (error: any) {
        if (error?.code !== 'E_PICKER_CANCELLED') {
          pushNotice('Unable to access your media library right now.');
        }
      } finally {
        setIsPickingMedia(false);
      }
    };

    Alert.alert(
      'Attach Media',
      'Choose what you want to attach.',
      [
        { text: 'Photo (Crop)', onPress: () => { void pickPhotoWithCrop(); } },
        { text: 'Video', onPress: () => { void pickVideo(); } },
        { text: 'Cancel', style: 'cancel' },
      ],
      { cancelable: true },
    );
  };

  /* ── Comment logic ─────────────────────────────────── */
  const openComments = (postId: number) => {
    setActivePostId(postId);
    setCommentDraft('');
    setReplyToCommentId(null);
    setCommentSort('top');
    setCommentVisible(true);
    void fetchPostComments(postId);
  };
  const submitComment = async () => {
    if (!activePostId) return;
    const v = Validation.commentText(commentDraft);
    if (!v.isValid) { pushNotice(v.error!); return; }
    setIsSubmittingComment(true);
    try {
      const added = await addComment(activePostId, commentDraft.trim(), replyToCommentId);
      if (!added) {
        pushNotice('Could not add your comment. Please retry.');
        return;
      }
      setCommentDraft('');
      setReplyToCommentId(null);
      pushNotice('Comment added.');
    } catch {
      pushNotice('Could not add your comment. Please retry.');
    } finally {
      setIsSubmittingComment(false);
    }
  };

  /* ── Consent ───────────────────────────────────────── */
  const openConsent = (outingId: number) => { setPendingOutingId(outingId); setConsentChecked(false); setConsentVisible(true); };
  const [joining, setJoining] = useState(false);
  const confirmAction = async () => {
    if (!pendingOutingId || !consentChecked || joining) return;
    setJoining(true);
    try {
      const result = session?.user?.id
        ? await joinOuting(pendingOutingId)
        : isUserInvited(pendingOutingId, currentUserId)
          ? acceptInvitation(pendingOutingId, currentUserId)
          : rsvpOuting(pendingOutingId, currentUserId);
      setConsentVisible(false);
      setPendingOutingId(null);
      pushNotice({
        confirmed: "You're in!",
        pending: 'Request sent.',
        full: 'This outing is full.',
        blocked: 'Invite-only outing.',
        already: 'Already registered.',
      }[result]);
    } catch {
      setConsentVisible(false);
      pushNotice('Could not update your RSVP. Please retry.');
    } finally {
      setJoining(false);
    }
  };

  const getCtaLabel = (outingId: number) => {
    const status = getOutingStatus(outingId, currentUserId);
    if (status === 'confirmed') return '✓ Joined';
    if (session?.user?.id ? invitations.has(outingId) : isUserInvited(outingId, currentUserId)) return 'Accept invite';
    if (status === 'pending') return '⌚ Requested';
    const o = outings.find((x) => x.id === outingId);
    return o?.joinMode === 'host_review' ? 'Request' : 'Join';
  };

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 70,
    minimumViewTime: 250,
  }).current;

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const firstVisibleVideo = viewableItems.find((token) => {
        const post = token.item as Post | undefined;
        return !!post && post.mediaKind === 'video' && !!post.mediaUrl;
      });
      setActiveVideoPostId(firstVisibleVideo ? (firstVisibleVideo.item as Post).id : null);
    },
  ).current;

  /* ── Comment tree ──────────────────────────────────── */
  const activeComments = useMemo(() => (activePostId ? commentsByPost[activePostId] || [] : []), [activePostId, commentsByPost]);
  const sortedActiveComments = useMemo(() => {
    const list = [...activeComments];
    if (commentSort === 'new') return list.sort((a, b) => b.createdAt - a.createdAt);
    return list.sort((a, b) => {
      const d = (b.score + (commentVotes[b.id] || 0)) - (a.score + (commentVotes[a.id] || 0));
      return d !== 0 ? d : b.createdAt - a.createdAt;
    });
  }, [activeComments, commentSort, commentVotes]);

  const sortedChildren = (parentId: number | null) => sortedActiveComments.filter((c) => c.parentId === parentId);
  const replyTarget = replyToCommentId ? sortedActiveComments.find((c) => c.id === replyToCommentId) : null;

  const renderComment = (c: FeedComment, depth = 0): React.ReactNode => {
    const vote = commentVotes[c.id] || 0;
    const score = c.score + vote;
    const kids = sortedChildren(c.id);
    return (
      <View key={c.id} style={{ marginBottom: 6, marginLeft: Math.min(depth, 3) * 16, borderLeftWidth: depth > 0 ? 2 : 0, borderLeftColor: t.border, paddingLeft: depth > 0 ? 12 : 0 }}>
        <View style={{ paddingVertical: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <Syne size={12} style={{ color: t.text }}>{c.user}</Syne>
            <Sans size={10} color={t.textDim}>{formatCommentTime(c.createdAt)}</Sans>
          </View>
          <Sans size={13} color={t.textSub} style={{ lineHeight: 19, marginBottom: 6 }}>{c.text}</Sans>
          <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
            <Pressable onPress={() => toggleCommentVoteStore(c.id, 1)}><Sans size={12} weight={vote === 1 ? '700' : '400'} color={vote === 1 ? t.accent : t.textMute}>▲</Sans></Pressable>
            <Sans size={12} weight="700" color={t.textSub}>{score}</Sans>
            <Pressable onPress={() => toggleCommentVoteStore(c.id, -1)}><Sans size={12} weight={vote === -1 ? '700' : '400'} color={vote === -1 ? t.danger : t.textMute}>▼</Sans></Pressable>
            <Pressable onPress={() => setReplyToCommentId(c.id)}><Sans size={11} weight="600" color={t.textDim}>Reply</Sans></Pressable>
          </View>
        </View>
        {kids.map((k) => renderComment(k, depth + 1))}
      </View>
    );
  };

  const renderPostItem = ({ item: post }: { item: Post }) => {
    const isLiked = liked[post.id];
    const saved = savedPosts.includes(post.id);
    const isOwnPost =
      (!!session?.user?.id && post.authorUserId === session.user.id) ||
      post.user === 'You';
    const commentCount = Math.max(post.comments || 0, (commentsByPost[post.id] || []).length);
    const likeCount = Math.max(0, post.likes || 0);
    const authorScreenId = post.authorUserId ? stableUserIdFromUuid(post.authorUserId) : null;
    const taggedOuting = post.outingId ? visibleOutings.find((o) => o.id === post.outingId) || null : null;
    const muted = videoMutedByPost[post.id] !== false;
    const playing = isFocused && activeVideoPostId === post.id;

    return (
      <View style={{ marginBottom: 20, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface }}>
        <Pressable
          onPress={() => {
            if (isOwnPost) {
              navigation.navigate('Main', { screen: 'MeTab' });
              return;
            }
            if (post.authorUserId) {
              navigation.navigate('UserDetails', { userUid: post.authorUserId, userId: authorScreenId });
              return;
            }
            if (authorScreenId) navigation.navigate('UserDetails', { userId: authorScreenId });
          }}
          disabled={!isOwnPost && !authorScreenId}
          style={{ flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12 }}
        >
          <View style={{ width: 40, height: 40, backgroundColor: t.surfaceHigh, borderWidth: 2, borderColor: t.border, alignItems: 'center', justifyContent: 'center' }}>
            {post.avatarUrl ? (
              <Image source={{ uri: post.avatarUrl }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
            ) : (
              <Syne size={12} style={{ color: t.text }}>{post.avatar}</Syne>
            )}
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Syne size={14} style={{ color: t.text }}>{post.user}</Syne>
              <ActTag id={post.activity} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
              <Sans size={11} color={t.textDim}>{post.time}</Sans>
              {post.location ? <Sans size={11} color={t.textDim}>· {post.location}</Sans> : null}
            </View>
          </View>
        </Pressable>

        <Pressable onPress={() => navigation.navigate('PostDetails', { postId: post.id })} style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
          <Sans size={15} color={t.text} style={{ lineHeight: 23 }}>{post.text}</Sans>
        </Pressable>

        {post.mediaUrl ? (
          <Pressable onPress={() => navigation.navigate('PostDetails', { postId: post.id })}>
            {post.mediaKind === 'image' ? (
              <Image source={{ uri: post.mediaUrl }} style={{ width: '100%', height: 240, backgroundColor: t.surfaceHigh }} resizeMode="cover" />
            ) : (
              <View style={{ position: 'relative', borderTopWidth: 1, borderTopColor: t.border, backgroundColor: t.surfaceHigh }}>
                <Video
                  source={{ uri: post.mediaUrl }}
                  style={{ width: '100%', height: 240, backgroundColor: t.surfaceHigh }}
                  resizeMode="cover"
                  repeat
                  muted={muted}
                  paused={!playing}
                  playInBackground={false}
                  playWhenInactive={false}
                  ignoreSilentSwitch="ignore"
                />
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation?.();
                    setVideoMutedByPost((prev) => ({ ...prev, [post.id]: !muted }));
                  }}
                  style={{
                    position: 'absolute',
                    right: 10,
                    bottom: 10,
                    borderWidth: 1,
                    borderColor: '#fff',
                    backgroundColor: '#00000088',
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                  }}
                >
                  <Sans size={11} weight="700" color="#fff">{muted ? 'Sound Off' : 'Sound On'}</Sans>
                </Pressable>
              </View>
            )}
          </Pressable>
        ) : null}

        {taggedOuting ? (() => {
          const ctaLabel = getCtaLabel(taggedOuting.id);
          const disabled = ctaLabel === '✓ Joined' || ctaLabel === '⌚ Requested';
          const pCount = taggedOuting.attendees;
          return (
            <View style={{ borderTopWidth: 1, borderTopColor: t.border }}>
              <Pressable
                onPress={() => navigation.navigate('OutingDetails', { outingId: taggedOuting.id })}
                style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}
              >
                <View style={{ width: 4, height: 32, backgroundColor: t.accent }} />
                <View style={{ flex: 1 }}>
                  <Sans size={9} weight="700" color={t.textDim} style={{ letterSpacing: 1, marginBottom: 2 }}>TAGGED OUTING</Sans>
                  <Syne size={13} style={{ color: t.text }}>{taggedOuting.title}</Syne>
                  <Sans size={11} color={t.textDim}>{taggedOuting.date} · {taggedOuting.time} · {pCount} going</Sans>
                </View>
                <NeoBtn small invert={disabled} disabled={disabled} onPress={() => openConsent(taggedOuting.id)}>
                  {ctaLabel}
                </NeoBtn>
              </Pressable>
            </View>
          );
        })() : null}

        <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: t.border }}>
          <Pressable
            onPress={() => { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); likePost(post.id); }}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 12, gap: 6, borderRightWidth: 1, borderRightColor: t.border }}
          >
            <Sans size={13} color={isLiked ? t.accent : t.textDim}>{isLiked ? '♥' : '♡'}</Sans>
            <Sans size={12} weight={isLiked ? '700' : '500'} color={isLiked ? t.accent : t.textDim}>{likeCount}</Sans>
          </Pressable>
          <Pressable
            onPress={() => openComments(post.id)}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 12, gap: 6, borderRightWidth: 1, borderRightColor: t.border }}
          >
            <Sans size={13} color={t.textDim}>💬</Sans>
            <Sans size={12} weight="500" color={t.textDim}>{commentCount}</Sans>
          </Pressable>
          <Pressable
            onPress={() => void shareContent('post', post.id, `${post.user} on Outing: ${post.text || 'Shared a post'}`.slice(0, 220))}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 12, gap: 6, borderRightWidth: 1, borderRightColor: t.border }}
          >
            <Sans size={12} weight="500" color={t.textDim}>Share</Sans>
          </Pressable>
          <Pressable
            onPress={() => { const next = toggleSavedPost(post.id); pushNotice(next ? 'Saved.' : 'Removed.'); }}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 12, gap: 6 }}
          >
            <Sans size={13} color={saved ? t.accent : t.textDim}>{saved ? '★' : '☆'}</Sans>
          </Pressable>
        </View>
      </View>
    );
  };

  /* ═════════════════════════════════════════════════════════════════════ */
  /*  RENDER — CRED-inspired: dark, spacious, bold, rigid geometry       */
  /* ═════════════════════════════════════════════════════════════════════ */
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header wordmark />

      <FlatList
        data={visiblePosts}
        keyExtractor={(post) => String(post.id)}
        renderItem={renderPostItem}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        refreshing={refreshing}
        onRefresh={onRefresh}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 120 }}
        ListHeaderComponent={(
          <Pressable
            onPress={() => setComposeVisible(true)}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 14,
              borderWidth: 1, borderColor: t.border,
              padding: 16, marginBottom: 24,
            }}
          >
            <View style={{
              width: 36, height: 36,
              backgroundColor: t.surfaceHigh, borderWidth: 2, borderColor: t.border,
              alignItems: 'center', justifyContent: 'center',
            }}>
              <Syne size={11} style={{ color: t.text }}>{profile.initials || 'ME'}</Syne>
            </View>
            <Sans size={14} color={t.textDim} style={{ flex: 1 }}>Share a thought...</Sans>
          </Pressable>
        )}
        ListEmptyComponent={(
          <View style={{ alignItems: 'center', paddingVertical: 60 }}>
            <Text style={{ fontSize: 36, marginBottom: 12 }}>📭</Text>
            <Syne size={16} style={{ color: t.text, marginBottom: 4 }}>Nothing here yet</Syne>
            <Sans size={13} color={t.textDim}>Be the first to start a conversation.</Sans>
          </View>
        )}
      />

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/*  COMPOSER MODAL — Premium Compose Experience                   */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <Modal visible={composeVisible} transparent animationType="slide" onRequestClose={() => { setComposeVisible(false); resetComposer(); }}>
        <View style={{ flex: 1, backgroundColor: t.bg }}>

          {/* ── Header ────────────────────────────────────── */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: t.border }}>
            <Pressable onPress={() => { setComposeVisible(false); resetComposer(); }} style={{ padding: 8 }}>
              <Sans size={14} weight="600" color={t.textDim}>Discard</Sans>
            </Pressable>
            <View />
            <NeoBtn small onPress={submitPost} disabled={!canPublish || isPublishing}>
              {isPublishing ? 'Uploading...' : (composerMode === 'outing' ? 'Share Update' : 'Publish')}
            </NeoBtn>
          </View>

          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, paddingBottom: 200 }}>

            {/* ── Hero ────────────────────────────────────── */}
            <Syne size={24} style={{ color: t.text, marginBottom: 4 }}>Share something</Syne>
            <Sans size={13} color={t.textDim} style={{ marginBottom: 20 }}>
              Drop a thought, attach media, or tag an upcoming outing.
            </Sans>

            {/* ── Input Area ──────────────────────────────── */}
            <View style={{ borderWidth: 1, borderColor: t.border, marginBottom: 16 }}>
              <View style={{ flexDirection: 'row', gap: 12, padding: 14, borderBottomWidth: 1, borderBottomColor: t.border }}>
                <View style={{ width: 36, height: 36, backgroundColor: t.surfaceHigh, borderWidth: 2, borderColor: t.border, alignItems: 'center', justifyContent: 'center' }}>
                  <Syne size={11} style={{ color: t.text }}>{profile.initials || 'ME'}</Syne>
                </View>
                <View style={{ flex: 1 }}>
                  <Syne size={13} style={{ color: t.text }}>{profile.name || 'You'}</Syne>
                  <Sans size={10} color={t.textDim}>Posting publicly</Sans>
                </View>
              </View>
              <TextInput
                autoFocus value={draft} onChangeText={setDraft}
                placeholder={composerMode === 'outing' ? 'Add context for this outing...' : "What's worth sharing?"}
                placeholderTextColor={t.textDim} multiline maxLength={500}
                style={{ color: t.text, fontFamily: 'DMSans_1', fontSize: 16, minHeight: 100, padding: 14, textAlignVertical: 'top' }}
              />
              {/* Character progress */}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingBottom: 10 }}>
                <View style={{ flex: 1, height: 2, backgroundColor: t.border, marginRight: 12 }}>
                  <View style={{ width: `${Math.min(100, (draft.length / 500) * 100)}%`, height: '100%', backgroundColor: draft.length > 450 ? t.danger : t.text }} />
                </View>
                <Sans size={10} weight="600" color={draft.length > 450 ? t.danger : t.textDim}>{draft.length}/500</Sans>
              </View>
            </View>

            {/* ── Validation ──────────────────────────────── */}
            {composerValidationError ? (
              <View style={{ borderWidth: 1, borderColor: t.danger, padding: 12, marginBottom: 14, backgroundColor: t.surface }}>
                <Sans size={12} weight="600" color={t.danger}>{composerValidationError}</Sans>
              </View>
            ) : null}

            {/* ── Tagged Outing Preview ────────────────────── */}
            {selectedOutingId ? (() => {
              const o = visibleOutings.find(x => x.id === selectedOutingId);
              return o ? (
                <View style={{ borderWidth: 1, borderColor: t.border, marginBottom: 14 }}>
                  <View style={{ height: 3, backgroundColor: t.accent }} />
                  <View style={{ padding: 14 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                      <Sans size={9} weight="700" color={t.textDim} style={{ letterSpacing: 1 }}>TAGGED OUTING</Sans>
                      <Pressable onPress={() => { setSelectedOutingId(null); setComposerMode('post'); }}>
                        <Sans size={11} weight="700" color={t.textMute}>Remove</Sans>
                      </Pressable>
                    </View>
                    <Syne size={15} style={{ color: t.text, marginBottom: 2 }}>{o.title}</Syne>
                    <Sans size={12} color={t.textSub}>{o.date} · {o.time} · {o.location}</Sans>
                  </View>
                </View>
              ) : null;
            })() : null}

            {/* ── Media Preview ────────────────────────────── */}
            {selectedMedia?.uri ? (
              <View style={{ borderWidth: 1, borderColor: t.border, overflow: 'hidden', marginBottom: 14 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', padding: 10, borderBottomWidth: 1, borderBottomColor: t.border }}>
                  <Sans size={9} weight="700" color={t.textDim} style={{ letterSpacing: 1 }}>ATTACHMENT</Sans>
                  <Pressable onPress={() => setSelectedMedia(null)}>
                    <Sans size={11} weight="700" color={t.textMute}>Remove</Sans>
                  </Pressable>
                </View>
                {selectedMedia.kind === 'image' ? (
                  <Image source={{ uri: selectedMedia.uri }} style={{ width: '100%', height: 200 }} resizeMode="cover" />
                ) : (
                  <View style={{ paddingVertical: 36, alignItems: 'center', backgroundColor: t.surfaceHigh }}>
                    <Text style={{ fontSize: 24, marginBottom: 6 }}>▶</Text>
                    <Sans size={12} color={t.textSub}>Video ready to share</Sans>
                  </View>
                )}
              </View>
            ) : null}
          </ScrollView>

          {/* ── Bottom Shelf — Attach & Tag ────────────── */}
          <View style={{ borderTopWidth: 1, borderTopColor: t.border, backgroundColor: t.bg }}>

            {/* Activity selector */}
            {composerMode !== 'outing' && !selectedOutingId ? (
              <View style={{ paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.border }}>
                <Sans size={9} weight="700" color={t.textDim} style={{ letterSpacing: 1, marginBottom: 8 }}>ACTIVITY</Sans>
                {selectedActivity ? (
                  <Pressable onPress={() => setSelectedActivity('')} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: t.text, backgroundColor: t.text, paddingHorizontal: 12, paddingVertical: 7, alignSelf: 'flex-start' }}>
                    <Text style={{ fontSize: 13 }}>{activityCatalog.find(a => a.id === selectedActivity)?.emoji}</Text>
                    <Sans size={12} weight="700" color={t.bg}>{activityCatalog.find(a => a.id === selectedActivity)?.label}</Sans>
                    <Sans size={11} color={t.bg} style={{ opacity: 0.6 }}> ✕</Sans>
                  </Pressable>
                ) : (
                  <Pressable onPress={() => setShowFeedActivityPicker(true)} style={{ borderWidth: 1, borderColor: t.border, borderStyle: 'dashed', paddingHorizontal: 12, paddingVertical: 7, alignSelf: 'flex-start' }}>
                    <Sans size={12} weight="500" color={t.textDim}>Pick Activity</Sans>
                  </Pressable>
                )}
                <ActivityBubblePicker modal visible={showFeedActivityPicker} onClose={() => setShowFeedActivityPicker(false)}
                  selected={selectedActivity ? [selectedActivity] : []}
                  onToggle={(id) => { setSelectedActivity(id); setShowFeedActivityPicker(false); }} single title="Pick Activity" />
              </View>
            ) : null}

            {/* Outing picker */}
            {composerMode === 'outing' && !selectedOutingId ? (
              <View style={{ paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.border }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                  <Sans size={9} weight="700" color={t.textDim} style={{ letterSpacing: 1 }}>PICK AN OUTING TO TAG</Sans>
                  <Pressable onPress={() => setComposerMode('post')}><Sans size={10} weight="700" color={t.textMute}>Dismiss</Sans></Pressable>
                </View>
                {outingOptions.length === 0 ? (
                  <View style={{ padding: 14, borderWidth: 1, borderColor: t.border }}><Sans size={12} color={t.textDim}>No outings available.</Sans></View>
                ) : (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      {outingOptions.map((o) => (
                        <Pressable key={o.id} onPress={() => setSelectedOutingId(o.id)} style={{ width: 170, borderWidth: 1, borderColor: t.border, padding: 12 }}>
                          <Syne size={12} style={{ color: t.text, marginBottom: 3 }} numberOfLines={1}>{o.title}</Syne>
                          <Sans size={10} color={t.textSub} numberOfLines={1}>{o.date} · {o.time}</Sans>
                        </Pressable>
                      ))}
                    </View>
                  </ScrollView>
                )}
              </View>
            ) : null}

            {/* Action buttons */}
            <View style={{ flexDirection: 'row', padding: 14, gap: 10 }}>
              <Pressable onPress={() => void pickFromLibrary()} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderWidth: 1, borderColor: t.border }}>
                <Text style={{ fontSize: 14 }}>{isPickingMedia ? '⏳' : '📷'}</Text>
                <Sans size={12} weight="600" color={t.text}>Attach Media</Sans>
              </Pressable>
              {!selectedOutingId ? (
                <Pressable onPress={() => setComposerMode('outing')} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderWidth: 1, borderColor: composerMode === 'outing' ? t.text : t.border, backgroundColor: composerMode === 'outing' ? t.text : 'transparent' }}>
                  <Text style={{ fontSize: 14 }}>📅</Text>
                  <Sans size={12} weight="600" color={composerMode === 'outing' ? t.bg : t.text}>Tag Outing</Sans>
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>
      </Modal>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/*  COMMENTS MODAL                                                */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <Modal visible={commentVisible} transparent animationType="slide" onRequestClose={() => setCommentVisible(false)}>
        <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: 48 }}>
          <View style={{ paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: t.border }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <Syne size={18} style={{ color: t.text }}>Comments</Syne>
              <Pressable onPress={() => setCommentVisible(false)} style={{ padding: 8 }}><Sans size={13} weight="700" color={t.text}>Close</Sans></Pressable>
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(['top', 'new'] as CommentSort[]).map((m) => (
                <Pressable key={m} onPress={() => setCommentSort(m)} style={{ paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: commentSort === m ? t.text : t.border, backgroundColor: commentSort === m ? t.text : 'transparent' }}>
                  <Sans size={11} weight="700" color={commentSort === m ? t.bg : t.textSub}>{m === 'top' ? 'Top' : 'New'}</Sans>
                </Pressable>
              ))}
            </View>
          </View>

          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 140 }}>
            {sortedChildren(null).length === 0 ? (
              <View style={{ alignItems: 'center', paddingVertical: 40 }}>
                <Sans size={13} color={t.textDim}>No comments yet. Start the conversation.</Sans>
              </View>
            ) : null}
            {sortedChildren(null).map((c) => renderComment(c))}
          </ScrollView>

          <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, borderTopWidth: 1, borderTopColor: t.border, backgroundColor: t.bg, padding: 14, gap: 8 }}>
            {replyTarget ? (
              <View style={{ backgroundColor: t.surfaceHigh, paddingHorizontal: 10, paddingVertical: 8, flexDirection: 'row', justifyContent: 'space-between', borderWidth: 1, borderColor: t.border }}>
                <Sans size={11} color={t.textSub}>Replying to {replyTarget.user}</Sans>
                <Pressable onPress={() => setReplyToCommentId(null)}><Sans size={11} weight="700" color={t.textMute}>Clear</Sans></Pressable>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={commentDraft} onChangeText={setCommentDraft}
                placeholder={replyTarget ? `Reply to ${replyTarget.user}...` : 'Write a comment...'}
                placeholderTextColor={t.textDim} maxLength={300} multiline
                style={{ flex: 1, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, color: t.text, fontFamily: 'DMSans_1', paddingHorizontal: 14, paddingVertical: 10, minHeight: 44 }}
              />
              <NeoBtn small invert disabled={isSubmittingComment || !commentDraft.trim()} onPress={submitComment}>
                {isSubmittingComment ? 'Sending…' : 'Send'}
              </NeoBtn>
            </View>
          </View>
        </View>
      </Modal>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/*  CONSENT MODAL                                                 */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <Modal visible={consentVisible} transparent animationType="fade" onRequestClose={() => { if (!joining) setConsentVisible(false); }}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'center', padding: 20 }}>
          <View style={{ backgroundColor: t.bg, borderWidth: 2, borderColor: t.border }}>
            <View style={{ padding: 20, borderBottomWidth: 1, borderBottomColor: t.border }}>
              <Syne size={18} style={{ color: t.text, marginBottom: 8 }}>Confirm</Syne>
              <Sans size={13} color={t.textSub} style={{ lineHeight: 20 }}>Confirm your participation.</Sans>
            </View>
            <View style={{ padding: 20 }}>
              <Pressable onPress={() => setConsentChecked(v => !v)} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 20 }}>
                <View style={{ width: 20, height: 20, borderWidth: 2, borderColor: consentChecked ? t.accent : t.border, backgroundColor: consentChecked ? t.accent : 'transparent', alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
                  {consentChecked ? <Text style={{ color: '#fff', fontSize: 12 }}>✓</Text> : null}
                </View>
                <Sans size={13} color={t.textSub} style={{ flex: 1, lineHeight: 20 }}>I agree to the group guidelines and participation terms.</Sans>
              </Pressable>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <NeoBtn full small disabled={joining} onPress={() => setConsentVisible(false)} style={{ flex: 1 }}>Cancel</NeoBtn>
                <NeoBtn full small invert onPress={confirmAction} disabled={!consentChecked || joining} style={{ flex: 1 }}>Confirm</NeoBtn>
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Toast ────────────────────────────────────── */}
      {notice ? (
        <View style={{ position: 'absolute', left: 20, right: 20, bottom: 90, backgroundColor: t.text, borderWidth: 2, borderColor: t.text, padding: 12 }}>
          <Sans size={12} weight="600" color={t.bg}>{notice}</Sans>
        </View>
      ) : null}
      <PermissionGate
        visible={mediaGateVisible}
        type="media"
        settingsMode={mediaGateSettings}
        onAllow={handleMediaGateAllow}
        onDeny={handleMediaGateDeny}
      />
    </View>
  );
}

