import { StoryRail } from '../components/StoryRail';
import { shareContent } from '../services/shareContent';
import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { KeyboardAvoidingView, Platform, useWindowDimensions, NativeModules, FlatList, Image, LayoutAnimation, Modal, Pressable, ScrollView, Text, TextInput, View, ViewToken } from 'react-native';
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
import { PostPhotoEditor } from '../components/PostPhotoEditor';
import { postAreaLabel, readablePostPlace, entirePhoto, type CropRegion, type PostPhotoFilter, type PostArea } from '../services/postMedia';
import { readMediaArea } from '../services/mediaArea';
import { Validation } from '../services/validation';
import { launchImageLibrary } from 'react-native-image-picker';
import { ComposerMediaKind, ComposerMode, getComposerValidationError } from './feedComposerValidation';
import { SafeAreaView } from 'react-native-safe-area-context';
import Video from 'react-native-video';
import { useIsFocused } from '@react-navigation/native';

type CommentSort = 'top' | 'new';

interface ComposerMedia {
  uri: string;
  kind: Exclude<ComposerMediaKind, null>;
  originalUri: string;
  aspect: number;
  crop: CropRegion;
  filter: PostPhotoFilter;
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
  const { height: windowHeight } = useWindowDimensions();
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
  const [area, setArea] = useState<PostArea>();
  const [geoStatus, setGeoStatus] = useState<'locating' | 'off' | 'ready' | 'unavailable'>('off');
  const [editingCrop, setEditingCrop] = useState(false);
  const geoRevision = useRef(0);
  const busy = useRef(false);
  const uploadCache = useRef<{ uri: string; url: string; owner: string } | null>(null);
  const [composerError, setComposerError] = useState('');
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
    () => visibleOutings.filter(o => new Date(o.date+'T'+o.time).getTime() >= Date.now()).sort((a,b) => (a.date+a.time).localeCompare(b.date+b.time)),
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
  useEffect(() => {
    const uri = selectedMedia?.uri;
    return () => { if (uri) NativeModules.OutingPostMedia.discard(uri); };
  }, [selectedMedia?.uri]);
  const resetComposer = () => {
    geoRevision.current++;
    setGeoStatus('off'); setArea(undefined); setComposerError(''); uploadCache.current = null;
    setComposerMode('post'); setSelectedActivity(profile.activities?.[0] || 'running');
    setSelectedOutingId(null); setDraft(''); setSelectedMedia(null);
  };
  const closeComposer = () => {
    if (busy.current) return;
    setComposeVisible(false); resetComposer();
  };
  const locateAttachment = async () => {
    const revision = ++geoRevision.current;
    setGeoStatus('locating'); setArea(undefined);
    try {
      const coarse = await readMediaArea();
      if (!coarse) throw Error();
      if (geoRevision.current === revision) { setArea(coarse); setGeoStatus('ready'); }
    } catch { if (geoRevision.current === revision) setGeoStatus('unavailable'); }
  };

  const composerValidationError = useMemo(
    () => getComposerValidationError({ composerMode, draft, selectedMediaUri: selectedMedia?.uri, selectedMediaKind: selectedMedia?.kind || null, selectedOutingId }),
    [composerMode, draft, selectedMedia?.kind, selectedMedia?.uri, selectedOutingId],
  );
  const canPublish = !composerValidationError && !isPickingMedia && !editingCrop && geoStatus !== 'locating' && (composerMode === 'outing' || !!selectedActivity);

  const [isPublishing, setIsPublishing] = useState(false);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const submitPost = async () => {
    if (busy.current || geoStatus === 'locating') return;
    if (composerValidationError) { setComposerError(composerValidationError); return; }
    const taggedOuting = composerMode === 'outing' ? visibleOutings.find((o) => o.id === selectedOutingId) : null;
    if (composerMode === 'outing' && !taggedOuting) { setComposerError('Tagged outing no longer available.'); return; }
    
    const owner = session?.user?.id;
    if (!owner) { setComposerError('Sign in to publish.'); return; }
    busy.current = true;
    setUploadPercent(null); setComposerError(''); setIsPublishing(true);
    try {
      const cached = uploadCache.current;
      let uploadedUrl = selectedMedia && cached && cached.owner === owner && cached.uri === selectedMedia.uri ? cached.url : undefined;

      if (selectedMedia && !uploadedUrl) {
        setUploadPercent(0);
        const result = await uploadMedia(
          selectedMedia.uri,
          ({percent}) => setUploadPercent(Math.max(0, Math.min(100, percent))),
          'posts',
          { fileName: selectedMedia.name, mimeType: selectedMedia.mimeType },
        );
        if (result.success) {
          uploadedUrl = result.url;
          uploadCache.current = { uri: selectedMedia.uri, url: uploadedUrl, owner };
          setUploadPercent(null);
        } else {
          if (__DEV__ && result.debugError) {
            console.warn('Post upload debug:', result.debugError);
          }
          setComposerError(result.error || 'Could not upload this file. Try again.');
          return;
        }
      }

      const nextPost: Post = {
        id: Date.now(), user: 'You', avatar: profile.initials || 'ME',
        authorUserId: session?.user?.id,
        avatarUrl: profile.avatarUrl || undefined,
        activity: taggedOuting?.activity || selectedActivity, time: 'Just now', text: draft.trim(),
        likes: 0, comments: 0, location: selectedMedia ? (area ? postAreaLabel(area) : undefined) : profileCity,
        geoTagged: !!(selectedMedia && area), postArea: selectedMedia ? area : undefined,
        mediaKind: selectedMedia?.kind, mediaUrl: uploadedUrl, outingId: taggedOuting?.id,
      };

      const published = await createPost(nextPost);
      if (!published) {
        setComposerError('Could not publish. Try again.');
        return;
      }
      setComposeVisible(false);
      resetComposer();
      pushNotice('Published.');
    } catch { setComposerError('Could not publish. Try again.'); }
    finally { busy.current = false; setIsPublishing(false); }
  };

  const chooseMedia = async () => {
    if (busy.current) return;
    busy.current = true; setIsPickingMedia(true); setComposerError('');
    try {
      const result = await launchImageLibrary({ mediaType: 'mixed', selectionLimit: 1,
        includeBase64: false, includeExtra: false, assetRepresentationMode: 'compatible' });
      if (result.didCancel) return;
      const asset = result.assets?.[0];
      if (!asset?.uri || !asset.type || !/^(image|video)\//.test(asset.type)) throw Error();
      const kind = asset.type.startsWith('video/') ? 'video' : 'image';
      void locateAttachment();
      const uri: string = await NativeModules.OutingPostMedia.prepare(asset.uri, kind, 'Original');
      const aspect = kind === 'image' ? await new Promise<number>(resolve => Image.getSize(uri,(w,h) => resolve(h > 0 ? w/h : 1), () => resolve(1))) : 1;
      setSelectedMedia({ uri, originalUri: asset.uri, filter: 'Original', kind, aspect, crop: entirePhoto,
        mimeType: kind === 'image' ? 'image/jpeg' : 'video/mp4', name: kind === 'image' ? 'photo.jpg' : 'video.mp4' });
    } catch { setComposerError('Could not open this file. Choose another photo or video.'); }
    finally { busy.current = false; setIsPickingMedia(false); }
  };
  const editPhoto = async (filter: PostPhotoFilter, crop: CropRegion) => {
    if (!selectedMedia || selectedMedia.kind !== 'image' || busy.current) return false;
    busy.current = true; setIsPickingMedia(true); setComposerError('');
    try {
      const uri = await NativeModules.OutingPostMedia.edit(selectedMedia.originalUri,filter,crop.x,crop.y,crop.width,crop.height,false);
      setSelectedMedia({ ...selectedMedia, uri, filter, crop });
      return true;
    } catch { setComposerError('Could not edit this photo.'); return false; }
    finally { busy.current = false; setIsPickingMedia(false); }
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
              {post.location ? <Sans size={11} color={t.textDim}>· {readablePostPlace(post.location)}</Sans> : null}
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
        ListHeaderComponent={session?.user?.id ? <StoryRail key={session.user.id} owner={session.user.id}/> : null}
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
      <Modal visible={composeVisible} animationType="slide" onRequestClose={closeComposer}>
        <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingHorizontal: 16,
                paddingVertical: 10,
                borderBottomWidth: 1,
                borderColor: t.border,
              }}
            >
              <Pressable
                accessibilityRole="button"
                disabled={isPublishing || isPickingMedia}
                onPress={closeComposer}
                hitSlop={8}
              >
                <Sans color={t.textMute}>Cancel</Sans>
              </Pressable>
              <Syne size={20} style={{ color: t.text }}>
                New post
              </Syne>
              <Pressable
                accessibilityRole="button"
                disabled={!canPublish || isPublishing}
                onPress={() => void submitPost()}
                style={{
                  paddingVertical: 9,
                  paddingHorizontal: 16,
                  borderRadius: 20,
                  backgroundColor: t.text,
                  opacity: !canPublish || isPublishing ? 0.45 : 1,
                }}
              >
                <Sans size={13} weight="700" color={t.bg}>
                  {isPublishing ? (uploadPercent == null ? 'Saving…' : uploadPercent + '%') : 'Publish'}
                </Sans>
              </Pressable>
            </View>
            {isPublishing && uploadPercent !== null && (
              <View
                accessibilityRole="progressbar"
                accessibilityValue={{ min: 0, max: 100, now: uploadPercent }}
                style={{ height: 3, backgroundColor: t.border }}
              >
                <View style={{ height: 3, width: `${uploadPercent}%`, backgroundColor: t.accent }} />
              </View>
            )}
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 32 }}>
              {selectedMedia ? (
                <>
                  {selectedMedia.kind === 'image' ? (
                    <PostPhotoEditor
                      source={selectedMedia.originalUri}
                      preview={selectedMedia.uri}
                      aspect={selectedMedia.aspect}
                      crop={selectedMedia.crop}
                      filter={selectedMedia.filter}
                      busy={isPublishing || isPickingMedia}
                      onEdit={editPhoto}
                      onCropModeChange={setEditingCrop}
                    />
                  ) : (
                    <Video
                      source={{ uri: selectedMedia.uri }}
                      paused
                      controls
                      resizeMode="contain"
                      style={{ height: Math.min(windowHeight * 0.48, 480), backgroundColor: t.surfaceHigh }}
                    />
                  )}
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingHorizontal: 16,
                      paddingVertical: 7,
                      borderBottomWidth: 1,
                      borderColor: t.border,
                    }}
                  >
                    <Pressable
                      disabled={isPickingMedia || isPublishing}
                      onPress={() => void chooseMedia()}
                      hitSlop={7}
                    >
                      <Sans size={13} weight="700" color={t.text}>
                        Replace {selectedMedia.kind === 'image' ? 'photo' : 'video'}
                      </Sans>
                    </Pressable>
                    <Pressable
                      disabled={isPickingMedia || isPublishing}
                      onPress={() => {
                        ++geoRevision.current;
                        setArea(undefined);
                        setGeoStatus('off');
                        setSelectedMedia(null);
                      }}
                      hitSlop={7}
                    >
                      <Sans size={13} color={t.textMute}>
                        Remove
                      </Sans>
                    </Pressable>
                  </View>
                </>
              ) : (
                <Pressable
                  disabled={isPickingMedia || isPublishing}
                  accessibilityLabel="Choose photo or video"
                  onPress={() => void chooseMedia()}
                  style={{
                    margin: 16,
                    marginBottom: 0,
                    paddingVertical: 25,
                    alignItems: 'center',
                    backgroundColor: t.surfaceHigh,
                    borderRadius: 12,
                  }}
                >
                  <Syne size={26} style={{ color: t.text }}>
                    ＋
                  </Syne>
                  <Sans size={14} weight="700" color={t.text}>
                    {isPickingMedia ? 'Preparing media…' : 'Add photo or video'}
                  </Sans>
                </Pressable>
              )}
              <View style={{ paddingHorizontal: 18, paddingTop: 14 }}>
                <TextInput
                  value={draft}
                  onChangeText={setDraft}
                  editable={!isPublishing}
                  multiline
                  maxLength={500}
                  placeholder="Write a caption…"
                  accessibilityLabel="Caption"
                  placeholderTextColor={t.textMute}
                  style={{
                    minHeight: 76,
                    fontFamily: 'DMSans_1',
                    color: t.text,
                    fontSize: 17,
                    textAlignVertical: 'top',
                  }}
                />
                {draft.length >= 450 && (
                  <Sans size={11} color={t.textMute}>
                    {draft.length}/500
                  </Sans>
                )}
                {composerError ? (
                  <Sans color={t.danger} size={13}>
                    {composerError}
                  </Sans>
                ) : null}
                <View style={{ marginTop: 8, borderTopWidth: 1, borderColor: t.border }}>
                  {selectedMedia && (
                    <Pressable
                      disabled={isPublishing}
                      onPress={() => {
                        if (geoStatus === 'ready' || geoStatus === 'locating') {
                          ++geoRevision.current;
                          setArea(undefined);
                          setGeoStatus('off');
                        } else void locateAttachment();
                      }}
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        paddingVertical: 14,
                        borderBottomWidth: 1,
                        borderColor: t.border,
                      }}
                    >
                      <Sans size={14} color={t.text}>
                        {geoStatus === 'locating' ? 'Finding area…' : area ? postAreaLabel(area) : 'Add location'}
                      </Sans>
                      <Sans size={12} color={t.textMute}>
                        {geoStatus === 'locating'
                          ? 'Skip'
                          : area
                          ? 'Remove'
                          : geoStatus === 'unavailable'
                          ? 'Retry'
                          : '＋'}
                      </Sans>
                    </Pressable>
                  )}
                  {composerMode !== 'outing' && (
                    <Pressable
                      disabled={isPublishing}
                      onPress={() => setShowFeedActivityPicker(true)}
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        paddingVertical: 14,
                        borderBottomWidth: 1,
                        borderColor: t.border,
                      }}
                    >
                      <Sans size={14} color={t.text}>
                        Activity
                      </Sans>
                      <Sans size={13} weight="700" color={t.textSub}>
                        {activityCatalog.find(a => a.id === selectedActivity)?.label || 'Choose'} ›
                      </Sans>
                    </Pressable>
                  )}
                  <Pressable
                    disabled={isPublishing}
                    onPress={() => {
                      setComposerMode(composerMode === 'outing' ? 'post' : 'outing');
                      setSelectedOutingId(null);
                    }}
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      paddingVertical: 14,
                      borderBottomWidth: 1,
                      borderColor: t.border,
                    }}
                  >
                    <Sans size={14} color={t.text}>
                      {selectedOutingId
                        ? visibleOutings.find(o => o.id === selectedOutingId)?.title || 'Tagged outing'
                        : 'Tag an outing'}
                    </Sans>
                    <Sans size={13} color={t.textMute}>
                      {composerMode === 'outing' ? 'Remove' : '＋'}
                    </Sans>
                  </Pressable>
                  {composerMode === 'outing' &&
                    !selectedOutingId &&
                    (outingOptions.length ? (
                      <FlatList
                        horizontal
                        data={outingOptions}
                        keyExtractor={o => String(o.id)}
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={{ gap: 8, paddingVertical: 10 }}
                        renderItem={({ item: o }) => (
                          <Pressable
                            onPress={() => setSelectedOutingId(o.id)}
                            style={{ width: 180, padding: 12, backgroundColor: t.surfaceHigh, borderRadius: 8 }}
                          >
                            <Syne size={13} style={{ color: t.text }} numberOfLines={1}>
                              {o.title}
                            </Syne>
                            <Sans size={12} color={t.textMute}>
                              {o.date} · {o.time}
                            </Sans>
                          </Pressable>
                        )}
                      />
                    ) : (
                      <Sans size={13} color={t.textMute}>
                        No upcoming outings.
                      </Sans>
                    ))}
                </View>
              </View>
            </ScrollView>
            <ActivityBubblePicker
              modal
              visible={showFeedActivityPicker}
              onClose={() => setShowFeedActivityPicker(false)}
              selected={selectedActivity ? [selectedActivity] : []}
              onToggle={id => {
                setSelectedActivity(id);
                setShowFeedActivityPicker(false);
              }}
              single
              title="Choose activity"
            />
          </KeyboardAvoidingView>
        </SafeAreaView>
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

    </View>
  );
}

