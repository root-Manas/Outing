import { outingStart } from '../../features/outings/outingSchedule.ts';
import { syncSavedPosts, useSavedPostList } from '../../features/feed/savedPosts.ts';
import { FeedVideo } from '../../components/feed/FeedVideo.tsx';
import { StoryRail } from '../../components/feed/StoryRail.tsx';
import { FeedGlyph } from '../../components/feed/FeedGlyph.tsx';
import { shareContent } from '../../features/people/shareContent.ts';
import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, NativeModules, FlatList, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, ViewToken } from 'react-native';
import { AppDialog, showAppAlert } from '../../components/AppDialog.tsx';
import { FeedPostCard, type CommentSort } from './FeedPostCard.tsx';
import { LoadingPlaceholder } from '../../components/LoadingPlaceholder.tsx';
import { sp } from '../../theme/tokens.ts';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { useActivityCatalog } from '../../features/activities/activityService.ts';
import { ActivityBubblePicker } from '../../components/ActivityBubblePicker.tsx';
import { NeoBtn } from '../../components/NeoBtn.tsx';
import { Header } from '../../components/Header.tsx';
import { Syne, Sans } from '../../components/Wordmark.tsx';
import { normalizeMediaUrl, useAppStore, type FeedComment, Post, stableUserIdFromUuid } from '../../store/appStore.ts';
import { useOutingInvitations, joinOrRsvpOuting } from '../../features/outings/outingAttendance.ts';
import { uploadMedia } from '../../features/media/uploadService.ts';
import { PostPhotoEditor } from '../../components/feed/PostPhotoEditor.tsx';
import { postAreaLabel, entirePhoto, photoFilterMatrix, type CropRegion, type PostPhotoFilter, type PostArea } from '../../features/media/postMedia.ts';
import { readMediaArea } from '../../features/media/mediaArea.ts';
import { Validation } from '../../lib/validation.ts';
import { feedPreviewUrl } from '../../features/media/feedPreview.ts';
import { checkTextSafetyLocal, moderateContent } from '../../features/moderation/contentModeration.ts';
import { computeOutingPostPhase } from '../../features/outings/outingCheckIn.ts';
import { pickComposerMedia, type MediaSource } from '../../features/media/captureMedia.ts';
import { ComposerMediaKind, ComposerMode, getComposerValidationError } from '../../features/feed/feedComposerValidation.ts';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useTransientNotice } from '../../hooks/useTransientNotice';
import { useIsFocused } from '@react-navigation/native';

const feedFilters = ['For you', 'Photos', 'Videos', 'Outings', 'Saved'] as const;
const emptyFeed = { 'For you': 'No posts yet', Photos: 'No photos yet', Videos: 'No videos yet', Outings: 'No outing posts yet', Saved: 'No saved posts yet' };
const actionStyle = { minHeight: 44, minWidth: 44, paddingHorizontal: 8, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' } as const;
const EMPTY_COMMENTS: FeedComment[] = [];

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


export function FeedScreen({ route, navigation }: any) {
  const activityCatalog = useActivityCatalog();
  const { t } = useTheme();

  const isFocused = useIsFocused();

  const posts = useAppStore((s) => s.posts);
  const likePost = useAppStore((s) => s.likePost);
  const createPost = useAppStore((s) => s.createPost);
  const updatePost = useAppStore((s) => s.updatePost);
  const deletePost = useAppStore((s) => s.deletePost);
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
  const getOutingStatus = useAppStore((s) => s.getOutingStatus);
  const isUserInvited = useAppStore((s) => s.isUserInvited);
  const toggleSavedPost = useAppStore((s) => s.toggleSavedPost);
  const savedPosts = useAppStore((s) => s.savedPosts);

  const [storyOpen, setStoryOpen] = useState(false);
  const [composeVisible, setComposeVisible] = useState(false);
  const [discardPromptVisible, setDiscardPromptVisible] = useState(false);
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

  const feedRef = useRef<FlatList<Post>>(null);
  const isMountedRef = useRef(true);
  useEffect(() => () => { isMountedRef.current = false; }, []);
  const [rootLimits, setRootLimits] = useState<Record<number, number>>({});
  const [loadingThread, setLoadingThread] = useState<number | null>(null);
  const threadRequest = useRef(0);
  const [activePostId, setActivePostId] = useState<number | null>(null);
  const [commentDrafts, setCommentDrafts] = useState<Record<number, string>>({});
  const [replyToCommentIds, setReplyToCommentIds] = useState<Record<number, number | null>>({});
  const commentDraftsRef = useRef(commentDrafts);
  commentDraftsRef.current = commentDrafts;
  const replyToCommentIdsRef = useRef(replyToCommentIds);
  replyToCommentIdsRef.current = replyToCommentIds;
  const [commentSorts, setCommentSorts] = useState<Record<number, CommentSort>>({});
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const submittingReply = useRef(false);
  const [notice, setNotice] = useTransientNotice(2200);
  const [consentVisible, setConsentVisible] = useState(false);
  const [pendingOutingId, setPendingOutingId] = useState<number | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);
  const [activeVideoPostId, setActiveVideoPostId] = useState<number | null>(null);
  const [feedFilter, setFeedFilter] = useState<typeof feedFilters[number]>(route?.params?.openSaved ? 'Saved' : 'For you');
  const [hiddenPostIds, setHiddenPostIds] = useState<Record<number, boolean>>({});
  const [overflowTarget, setOverflowTarget] = useState<{ post: Post; isOwnPost: boolean } | null>(null);
  const [editTarget, setEditTarget] = useState<Post | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editError, setEditError] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const fetchFeed = useAppStore((s) => s.fetchFeed);
  const syncBackendData = useAppStore((s) => s.syncBackendData);

  const sessionUserId = session?.user?.id;
  const browsingSaved = feedFilter === 'Saved';
  useEffect(() => {
    if (sessionUserId && !browsingSaved) fetchFeed();
  }, [fetchFeed, sessionUserId, browsingSaved]);

  useEffect(() => {
    if (route?.params?.openComposer) {
      setComposeVisible(true);
      navigation.setParams({ openComposer: false });
    }
  }, [navigation, route?.params?.openComposer]);

  useEffect(() => {
    if (!route?.params?.openSaved) return;
    setActivePostId(null);
    setFeedFilter('Saved');
    feedRef.current?.scrollToOffset({offset: 0, animated: false});
    navigation.setParams({openSaved: false});
  }, [navigation, route?.params?.openSaved]);

  const consumeStoryRequest = useCallback(() => navigation.setParams({ openStory: false }), [navigation]);
  useEffect(() => {
    if (route?.params?.openStory) feedRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [route?.params?.openStory]);

  const pushNotice = setNotice;

  const visibleOutings = useMemo(
    () => outings.filter((outing) => (
      outing.visibility === 'public' || outing.createdBy === currentUserId ||
      outingParticipants[outing.id]?.[currentUserId] === 'confirmed' ||
      (session?.user?.id ? invitations.has(outing.id) : outing.invitedUserIds.includes(currentUserId))
    )),
    [currentUserId, invitations, outingParticipants, outings, session?.user?.id],
  );

  const outingOptions = useMemo(() => {
    const uid = session?.user?.id;
    const nowMs = Date.now();
    return visibleOutings
      .filter((o) => {
        if (outingStart(o).getTime() >= nowMs) return true;
        const { canPostRecap } = computeOutingPostPhase(o, {
          userId: currentUserId,
          uid,
          status: getOutingStatus(o.id, currentUserId),
        }, nowMs);
        return canPostRecap;
      })
      .sort((a, b) => outingStart(a).getTime() - outingStart(b).getTime());
  }, [visibleOutings, session?.user?.id, currentUserId, getOutingStatus]);

  useEffect(() => {
    const recapId = route?.params?.recapOutingId;
    if (typeof recapId !== 'number') return;
    setComposerMode('outing');
    setSelectedOutingId(recapId);
    setDraft('');
    setSelectedMedia(null);
    setComposerError('');
    setComposeVisible(true);
    navigation.setParams({ recapOutingId: undefined });
  }, [route?.params?.recapOutingId, navigation]);

  const profile = useAppStore((s) => s.profile);

  const [savedLimit, setSavedLimit] = useState(50);
  const [feedLimit, setFeedLimit] = useState(20);
  useEffect(() => {
    setFeedLimit(20);
  }, [feedFilter]);

  const {items: savedItems, loading: savedLoading, error: savedError, retry: retrySaved} = useSavedPostList(session?.user?.id, savedPosts, posts, feedFilter === 'Saved' ? savedLimit : 0);
  const [savedIndex, setSavedIndex] = useState<{owner: string; ok: boolean}>();
  const [savedAttempt, setSavedAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setSavedIndex(undefined);
    if (!browsingSaved || !sessionUserId) return;
    const finish = (ok: boolean) => { if (active) setSavedIndex({owner: sessionUserId, ok}); };
    void syncSavedPosts(sessionUserId).then(finish, () => finish(false));
    return () => { active = false; };
  }, [browsingSaved, sessionUserId, savedAttempt]);
  const retryCollection = useCallback(() => {
    setSavedAttempt(n => n + 1);
    retrySaved();
  }, [retrySaved]);
  const collectionBusy = savedLoading || (!!sessionUserId && savedIndex?.owner !== sessionUserId);
  const collectionError = savedError || savedIndex?.ok === false;
  const filteredPosts = useMemo(() => {
    if (feedFilter === 'Saved') return savedItems.filter((p) => !hiddenPostIds[p.id]);
    return posts.filter((post) => {
      if (hiddenPostIds[post.id]) return false;
      switch (feedFilter) {
        case 'Photos': return post.mediaKind === 'image';
        case 'Videos': return post.mediaKind === 'video';
        case 'Outings': return !!post.outingId;
        default: return true;
      }
    });
  }, [feedFilter, hiddenPostIds, posts, savedItems]);

  const visiblePosts = useMemo(
    () => (feedFilter === 'Saved' ? filteredPosts : filteredPosts.slice(0, feedLimit)),
    [feedFilter, filteredPosts, feedLimit],
  );

  const refreshingRef = useRef(false);
  const onRefresh = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    try {
      if (feedFilter === 'Saved' && sessionUserId) {
        retryCollection();
        return;
      }
      const [backend, feed] = await Promise.allSettled([
        syncBackendData({ force: true }),
        fetchFeed(undefined, undefined, { force: true }),
      ]);
      if (feed.status === 'fulfilled' && feed.value === 'superseded') return;
      if (backend.status === 'rejected' || feed.status === 'rejected' || feed.value === 'failed') {
        pushNotice('Could not refresh feed.');
      }
    } catch {
      pushNotice('Could not refresh feed.');
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  }, [feedFilter, sessionUserId, retryCollection, fetchFeed, pushNotice, syncBackendData]);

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
    if (draft.trim() || selectedMedia || selectedOutingId !== null) {
      setDiscardPromptVisible(true);
      return;
    }
    setComposeVisible(false);
    setComposerError('');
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
    const preCheck = checkTextSafetyLocal(draft);
    if (!preCheck.allowed) { setComposerError(preCheck.reason || 'Content blocked.'); return; }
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
          { fileName: selectedMedia.name, mimeType: selectedMedia.mimeType, userId: owner, feedPreview: true },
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

      const modCheck = await moderateContent({
        text: draft.trim(),
        imageUrl: selectedMedia?.kind === 'image'
          ? uploadedUrl
          : selectedMedia?.kind === 'video'
            ? feedPreviewUrl(uploadedUrl, owner)
            : undefined,
      });
      if (!modCheck.allowed) {
        setComposerError(modCheck.reason || 'Content blocked by safety guidelines.');
        return;
      }

      const outingPhase = taggedOuting
        ? computeOutingPostPhase(taggedOuting, {
            userId: currentUserId,
            uid: session?.user?.id,
            status: getOutingStatus(taggedOuting.id, currentUserId),
          }).phase
        : undefined;

      const nextPost: Post = {
        id: Date.now(), user: 'You', avatar: profile.initials || 'ME',
        authorUserId: session?.user?.id,
        avatarUrl: profile.avatarUrl || undefined,
        activity: taggedOuting?.activity || selectedActivity, time: 'Just now', text: draft.trim(),
        likes: 0, comments: 0, location: selectedMedia ? (area ? postAreaLabel(area) : undefined) : profileCity,
        geoTagged: !!(selectedMedia && area), postArea: selectedMedia ? area : undefined,
        mediaKind: selectedMedia?.kind, mediaUrl: uploadedUrl, outingId: taggedOuting?.id,
        outingPhase,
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

  const chooseMedia = async (source: MediaSource = 'library') => {
    if (busy.current) return;
    busy.current = true; setIsPickingMedia(true); setComposerError('');
    try {
      const result = await pickComposerMedia(source, { includeBase64: false, includeExtra: false });
      if (result.didCancel) return;
      const asset = result.assets?.[0];
      if (!asset?.uri) throw Error();
      const mime = (asset.type || '').toLowerCase();
      const nameHint = (asset.fileName || asset.uri || '').toLowerCase();
      const isVideo = mime.startsWith('video/') || /\.(mp4|mov|m4v|webm)(\?|$)/i.test(nameHint);
      const isImage = mime.startsWith('image/') || (!mime && !isVideo);
      if (!isVideo && !isImage) throw Error();
      const kind: 'image' | 'video' = isVideo ? 'video' : 'image';
      void locateAttachment();
      const uri = asset.uri;
      const aspect = kind === 'image'
        ? (asset.width && asset.height && asset.height > 0
            ? asset.width / asset.height
            : await new Promise<number>(resolve => Image.getSize(uri, (w, h) => resolve(h > 0 ? w / h : 1), () => resolve(1))))
        : 1;
      if (!isMountedRef.current) return;
      const rawMime = (asset.type || '').toLowerCase();
      const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      setSelectedMedia({
        uri,
        originalUri: uri,
        filter: 'Original',
        kind,
        aspect,
        crop: entirePhoto,
        mimeType: normalizedMime || (kind === 'image' ? 'image/jpeg' : 'video/mp4'),
        name: asset.fileName || (kind === 'image' ? 'photo.jpg' : 'video.mp4'),
      });
    } catch (cause) { setComposerError(cause instanceof Error && cause.message ? cause.message : 'Could not open this file. Choose another photo or video.'); }
    finally { busy.current = false; setIsPickingMedia(false); }
  };
  const editPhoto = async (filter: PostPhotoFilter, crop: CropRegion) => {
    if (!selectedMedia || selectedMedia.kind !== 'image' || busy.current) return false;
    busy.current = true; setIsPickingMedia(true); setComposerError('');
    try {
      const uri = await NativeModules.OutingPostMedia.edit(selectedMedia.originalUri,photoFilterMatrix(filter),crop.x,crop.y,crop.width,crop.height,false);
      setSelectedMedia({ ...selectedMedia, uri, filter, crop });
      return true;
    } catch { setComposerError('Could not edit this photo.'); return false; }
    finally { busy.current = false; setIsPickingMedia(false); }
  };

  const openComments = useCallback((postId: number) => {
    if (isSubmittingComment) return;
    const request = ++threadRequest.current;
    if (activePostId === postId) {
      setActivePostId(null);
      return;
    }
    setActivePostId(postId);
    setLoadingThread(postId);
    void fetchPostComments(postId).finally(() => {
      if (threadRequest.current === request) setLoadingThread(null);
    });
  }, [activePostId, fetchPostComments, isSubmittingComment]);

  useEffect(() => {
    if (!isFocused || activePostId == null) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!submittingReply.current) setActivePostId(null);
      return true;
    });
    return () => subscription.remove();
  }, [isFocused, activePostId]);

  const submitComment = useCallback(async (postId: number) => {
    if (submittingReply.current) return;
    const draftText = commentDraftsRef.current[postId] || '';
    const v = Validation.commentText(draftText);
    if (!v.isValid) { pushNotice(v.error!); return; }
    const commentCheck = checkTextSafetyLocal(draftText);
    if (!commentCheck.allowed) { pushNotice(commentCheck.reason || 'Comment blocked.'); return; }
    submittingReply.current = true;
    setIsSubmittingComment(true);
    try {
      const replyId = replyToCommentIdsRef.current[postId] ?? null;
      const added = await addComment(postId, draftText.trim(), replyId);
      if (!added) {
        pushNotice('Could not add your comment. Please retry.');
        return;
      }
      if (commentDraftsRef.current[postId] === draftText && (replyToCommentIdsRef.current[postId] ?? null) === replyId) {
        setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
        setReplyToCommentIds((prev) => ({ ...prev, [postId]: null }));
      }
      pushNotice('Comment added.');
    } catch {
      pushNotice('Could not add your comment. Please retry.');
    } finally {
      submittingReply.current = false;
      setIsSubmittingComment(false);
    }
  }, [addComment, pushNotice]);

  const openConsent = useCallback((outingId: number) => {
    setPendingOutingId(outingId);
    setConsentChecked(false);
    setConsentVisible(true);
  }, []);
  const [joining, setJoining] = useState(false);
  const confirmAction = async () => {
    if (!pendingOutingId || !consentChecked || joining) return;
    setJoining(true);
    setNotice(null);
    try {
      const result = await joinOrRsvpOuting(pendingOutingId, {
        uid: session?.user?.id, userId: currentUserId, invited: isUserInvited(pendingOutingId, currentUserId),
      });
      setConsentVisible(false);
      setPendingOutingId(null);
      if (result === 'full') pushNotice('This outing is full.');
      if (result === 'blocked') pushNotice('This outing is no longer available to join.');
    } catch {
      setConsentVisible(false);
      pushNotice('Could not update your RSVP. Please retry.');
    } finally {
      setJoining(false);
    }
  };

  const getCtaLabel = useCallback((outingId: number) => {
    const status = getOutingStatus(outingId, currentUserId);
    if (status === 'confirmed') return '✓ Joined';
    if (session?.user?.id ? invitations.has(outingId) : isUserInvited(outingId, currentUserId)) return 'Accept invite';
    if (status === 'pending') return '⌚ Requested';
    const o = outings.find((x) => x.id === outingId);
    return o?.joinMode === 'host_review' ? 'Request' : 'Join';
  }, [currentUserId, getOutingStatus, invitations, isUserInvited, outings, session?.user?.id]);

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 50,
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

  const handleOpenAuthor = useCallback((post: Post, isOwnPost: boolean) => {
    if (isOwnPost) navigation.navigate('MeTab');
    else if (post.authorUserId) {
      navigation.navigate('UserDetails', {
        userUid: post.authorUserId,
        userId: stableUserIdFromUuid(post.authorUserId),
      });
    }
  }, [navigation]);

  const handleActivateVideo = useCallback((postId: number) => {
    setActivePostId(null);
    setActiveVideoPostId(postId);
  }, []);

  const handleOpenOuting = useCallback((outingId: number) => {
    navigation.navigate('OutingDetails', { outingId });
  }, [navigation]);

  const handleOpenSharedOuting = useCallback((outingId: number) => {
    navigation.navigate('SharedItem', { kind: 'outing', id: outingId });
  }, [navigation]);

  const handleSharePost = useCallback((post: Post) => {
    void shareContent('post', post.id, `${post.user} on Outing: ${post.text || 'Shared a post'}`.slice(0, 220));
  }, []);

  const handleOpenOverflow = useCallback((post: Post, isOwnPost: boolean) => {
    setOverflowTarget({ post, isOwnPost });
  }, []);

  const handleChangeCommentSort = useCallback((postId: number, sort: CommentSort) => {
    setCommentSorts((prev) => ({ ...prev, [postId]: sort }));
  }, []);

  const handleChangeCommentDraft = useCallback((postId: number, text: string) => {
    setCommentDrafts((prev) => ({ ...prev, [postId]: text }));
  }, []);

  const handleSetReplyTo = useCallback((postId: number, commentId: number | null) => {
    setReplyToCommentIds((prev) => ({ ...prev, [postId]: commentId }));
  }, []);

  const handleRetryComments = useCallback((postId: number) => {
    void fetchPostComments(postId);
  }, [fetchPostComments]);

  const handleShowMoreComments = useCallback((postId: number) => {
    setRootLimits((prev) => ({ ...prev, [postId]: (prev[postId] ?? 4) + 8 }));
  }, []);

  const renderPostItem = useCallback(({ item: post }: { item: Post }) => {
    const isOwnPost = !!session?.user?.id && post.authorUserId === session.user.id;
    const taggedOuting = post.outingId ? visibleOutings.find((o) => o.id === post.outingId) || null : null;
    const expanded = activePostId === post.id;
    const playing = isFocused && activeVideoPostId === post.id && !composeVisible && !expanded && !consentVisible && !storyOpen && !overflowTarget && !editTarget;
    const isLiked = liked[post.id] ?? post.likedByUser ?? false;
    const cardPost = isLiked === !!post.likedByUser ? post : { ...post, likes: Math.max(0, post.likes + (isLiked ? 1 : -1)) };

    return (
      <FeedPostCard
        post={cardPost}
        isLiked={isLiked}
        saved={savedPosts.includes(post.id)}
        isOwnPost={isOwnPost}
        expanded={expanded}
        playing={playing}
        loadingThread={loadingThread === post.id}
        comments={commentsByPost[post.id] || EMPTY_COMMENTS}
        commentVotes={commentVotes}
        taggedOuting={taggedOuting}
        ctaLabel={taggedOuting ? getCtaLabel(taggedOuting.id) : null}
        commentDraft={commentDrafts[post.id] || ''}
        replyToCommentId={replyToCommentIds[post.id] ?? null}
        commentSort={commentSorts[post.id] ?? 'top'}
        rootLimit={rootLimits[post.id] ?? 4}
        isSubmittingComment={isSubmittingComment}
        onOpenAuthor={handleOpenAuthor}
        onOpenComments={openComments}
        onActivateVideo={handleActivateVideo}
        onOpenOuting={handleOpenOuting}
        onOpenSharedOuting={handleOpenSharedOuting}
        onOpenConsent={openConsent}
        onLikePost={likePost}
        onSharePost={handleSharePost}
        onToggleSaved={toggleSavedPost}
        onOpenOverflow={handleOpenOverflow}
        onChangeCommentSort={handleChangeCommentSort}
        onChangeCommentDraft={handleChangeCommentDraft}
        onSetReplyTo={handleSetReplyTo}
        onSubmitComment={submitComment}
        onRetryComments={handleRetryComments}
        onShowMoreComments={handleShowMoreComments}
        onToggleCommentVote={toggleCommentVoteStore}
      />
    );
  }, [
    activePostId,
    activeVideoPostId,
    commentDrafts,
    commentSorts,
    commentVotes,
    commentsByPost,
    composeVisible,
    consentVisible,
    getCtaLabel,
    handleActivateVideo,
    handleChangeCommentDraft,
    handleChangeCommentSort,
    handleOpenAuthor,
    handleOpenOuting,
    handleOpenSharedOuting,
    handleOpenOverflow,
    handleRetryComments,
    handleSetReplyTo,
    handleSharePost,
    handleShowMoreComments,
    isFocused,
    isSubmittingComment,
    likePost,
    liked,
    loadingThread,
    openComments,
    openConsent,
    replyToCommentIds,
    rootLimits,
    savedPosts,
    session?.user?.id,
    storyOpen,
    submitComment,
    editTarget,
    overflowTarget,
    toggleCommentVoteStore,
    toggleSavedPost,
    visibleOutings,
  ]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header wordmark />

      <FlatList
        onEndReached={() => {
          if (feedFilter === 'Saved') {
            if (!collectionBusy && !collectionError && savedLimit < savedPosts.length) setSavedLimit((n) => n + 50);
          } else if (feedLimit < filteredPosts.length) {
            setFeedLimit((n) => n + 20);
          }
        }}
        onEndReachedThreshold={0.4}
        ref={feedRef}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        data={visiblePosts}
        keyExtractor={(post) => String(post.id)}
        renderItem={renderPostItem}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        refreshing={refreshing}
        onRefresh={onRefresh}
        contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 120 }}
        initialNumToRender={3}
        maxToRenderPerBatch={4}
        windowSize={5}
        ListHeaderComponent={<>
          {session?.user?.id ? <StoryRail key={session.user.id} owner={session.user.id} onOverlayChange={setStoryOpen} openPicker={!!route?.params?.openStory} onPickerOpened={consumeStoryRequest} /> : null}
          {session?.user?.id ? (
            <View style={{ marginTop: 10, marginBottom: 4, padding: 12, borderRadius: 14, borderWidth: 2, borderBottomWidth: 4, borderColor: t.borderHi, backgroundColor: t.surface, gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 38, height: 38, borderRadius: 10, borderWidth: 2, borderColor: t.borderHi, backgroundColor: t.invBg, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                  {(typeof normalizeMediaUrl === 'function' ? normalizeMediaUrl(profile.avatarUrl) : profile.avatarUrl) ? (
                    <Image source={{ uri: typeof normalizeMediaUrl === 'function' ? normalizeMediaUrl(profile.avatarUrl) : profile.avatarUrl }} style={{ width: '100%', height: '100%' }} />
                  ) : (
                    <Syne size={13} style={{ color: t.inv }}>
                      {(profile.name || '').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || profile.initials || 'U'}
                    </Syne>
                  )}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Compose post"
                  onPress={() => setComposeVisible(true)}
                  style={{ flex: 1, minHeight: 40, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 10, borderWidth: 2, borderColor: t.border, backgroundColor: t.surfaceHigh }}
                >
                  <Sans size={14} color={t.textMute}>What's happening?</Sans>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Add media post"
                  onPress={() => { setComposeVisible(true); requestAnimationFrame(() => { void chooseMedia('library'); }); }}
                  style={{ width: 40, height: 40, borderRadius: 10, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, backgroundColor: t.surface, alignItems: 'center', justifyContent: 'center' }}
                >
                  <FeedGlyph name="media" color={t.text} size={18} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setComposeVisible(true)}
                  style={{ paddingHorizontal: 14, height: 40, borderRadius: 10, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, backgroundColor: t.invBg, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Sans size={12} weight="700" color={t.inv}>Post</Sans>
                </Pressable>
              </View>
            </View>
          ) : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 10, paddingBottom: 14 }}>
            {feedFilters.map(filter => <Pressable key={filter} accessibilityRole="button" accessibilityState={{ selected: filter === feedFilter }}
              onPress={() => { if (filter !== feedFilter) { setActivePostId(null); setFeedFilter(filter); } }} style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 8,
                borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi,
                justifyContent: 'center', backgroundColor: filter === feedFilter ? t.invBg : t.surface }}>
              <Sans weight="700" size={12} color={filter === feedFilter ? t.inv : t.text}>{filter}</Sans>
            </Pressable>)}
          </ScrollView>
        </>}
        ListFooterComponent={feedFilter === 'Saved' && collectionError && visiblePosts.length > 0 ?
          <Pressable accessibilityRole="button" onPress={retryCollection} style={actionStyle}>
            <Sans color={t.textSub}>Some saved posts couldn’t load. Retry</Sans>
          </Pressable> : browsingSaved && !collectionBusy && !collectionError && savedLimit < savedPosts.length ?
          <Pressable accessibilityRole="button" onPress={() => setSavedLimit(n => n + 50)} style={actionStyle}>
            <Sans color={t.textSub}>Load more saved posts</Sans>
          </Pressable> : null}
        ListEmptyComponent={feedFilter === 'Saved' && collectionBusy ? (
          <LoadingPlaceholder variant="feed" label="Loading saved posts" />
        ) : (
          <View style={{ alignItems: 'center', paddingVertical: 60 }}>

            <Syne size={16} style={{ color: t.text, marginBottom: 4 }}>{feedFilter === 'Saved' && collectionError ? 'Couldn’t load saved posts' : emptyFeed[feedFilter]}</Syne>
            <Pressable accessibilityRole="button" onPress={() => {
              if (feedFilter === 'Saved' && collectionError) retryCollection();
              else if (feedFilter === 'For you') setComposeVisible(true);
              else setFeedFilter('For you');
            }} style={actionStyle}>
              <Sans size={14} weight="700" color={t.text}>{feedFilter === 'Saved' && collectionError ? 'Retry' : feedFilter === 'For you' ? 'Create a post' : 'See all posts'}</Sans>
            </Pressable>
          </View>
        )}
      />

      <Modal visible={composeVisible} presentationStyle="fullScreen" statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={closeComposer}>
        <SafeAreaProvider style={{ backgroundColor: t.bg }}>
          <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: t.bg }}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingHorizontal: 16,
                paddingVertical: 10,
                borderBottomWidth: 2,
                borderColor: t.borderHi,
                gap: 10,
              }}
            >
              <Pressable
                accessibilityRole="button"
                disabled={isPublishing || isPickingMedia}
                onPress={closeComposer}
                style={{ paddingHorizontal: 10, minHeight: 34, justifyContent: 'center', borderRadius: 8, borderWidth: 2, borderBottomWidth: 3, borderColor: t.borderHi, backgroundColor: t.surface }}
              >
                <Sans size={12} weight="700" color={t.text}>Cancel</Sans>
              </Pressable>

              <Syne size={17} style={{ color: t.text }}>New post</Syne>

              <Pressable
                accessibilityRole="button"
                disabled={!canPublish || isPublishing}
                onPress={() => void submitPost()}
                style={{
                  paddingVertical: 7,
                  paddingHorizontal: 16,
                  borderRadius: 8,
                  borderWidth: 2,
                  borderBottomWidth: 3.5,
                  borderColor: t.borderHi,
                  backgroundColor: t.invBg,
                  opacity: !canPublish || isPublishing ? 0.45 : 1,
                }}
              >
                <Sans size={12} weight="700" color={t.inv}>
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

            <ScrollView scrollEnabled={!editingCrop} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}>
              <View style={{ paddingHorizontal: 16, paddingTop: 14, gap: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 10, borderWidth: 2, borderColor: t.borderHi, backgroundColor: t.invBg, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                    {(typeof normalizeMediaUrl === 'function' ? normalizeMediaUrl(profile.avatarUrl) : profile.avatarUrl) ? (
                      <Image source={{ uri: typeof normalizeMediaUrl === 'function' ? normalizeMediaUrl(profile.avatarUrl) : profile.avatarUrl }} style={{ width: '100%', height: '100%' }} />
                    ) : (
                      <Syne size={14} style={{ color: t.inv }}>
                        {(profile.name || '').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || profile.initials || 'U'}
                      </Syne>
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Syne size={14} style={{ color: t.text }}>{profile.name || 'You'}</Syne>
                    <Sans size={11} color={t.textMute}>
                      {composerMode === 'outing' && selectedOutingId
                        ? (() => {
                            const o = visibleOutings.find(x => x.id === selectedOutingId);
                            if (!o) return 'Tagging: Outing';
                            const { phase } = computeOutingPostPhase(o, {
                              userId: currentUserId,
                              uid: session?.user?.id,
                              status: getOutingStatus(o.id, currentUserId),
                            });
                            return `Tagging: ${o.title} (${phase === 'post' ? 'Verified Recap · +20 XP' : 'Pre-Outing'})`;
                          })()
                        : `Activity: ${activityCatalog.find(a => a.id === selectedActivity)?.label || 'Choose'}`}
                    </Sans>
                  </View>
                </View>

                <TextInput
                    value={draft}
                    onChangeText={setDraft}
                    editable={!isPublishing}
                    multiline
                    maxLength={500}
                    autoFocus={!selectedMedia}
                    placeholder="What's happening?"
                    accessibilityLabel="Caption"
                    placeholderTextColor={t.textMute}
                    style={{
                      minHeight: 88,
                      fontFamily: 'DMSans_1',
                      color: t.text,
                      fontSize: 18,
                      lineHeight: 24,
                      textAlignVertical: 'top',
                    }}
                  />

                {composerError ? (
                  <Sans color={t.danger} size={13}>
                    {composerError}
                  </Sans>
                ) : null}
              </View>

              {selectedMedia ? (
                <View style={{ marginTop: 8 }}>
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
                    <FeedVideo key={selectedMedia.uri} uri={selectedMedia.uri} active={composeVisible && isFocused} />
                  )}
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingHorizontal: 16,
                      paddingVertical: 10,
                      borderBottomWidth: 2,
                      borderColor: t.borderHi,
                      gap: 8,
                    }}
                  >
                    <Pressable
                      disabled={isPickingMedia || isPublishing}
                      onPress={() => void chooseMedia('library')}
                      style={{ paddingHorizontal: 12, minHeight: 34, justifyContent: 'center', borderRadius: 8, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, backgroundColor: t.surface }}
                    >
                      <Sans size={12} weight="700" color={t.text}>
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
                      style={{ paddingHorizontal: 12, minHeight: 34, justifyContent: 'center', borderRadius: 8, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, backgroundColor: t.surface }}
                    >
                      <Sans size={12} weight="700" color={t.danger}>
                        Remove
                      </Sans>
                    </Pressable>
                  </View>
                </View>
              ) : isPickingMedia ? (
                <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
                  <LoadingPlaceholder compact label="Preparing media" />
                </View>
              ) : null}

              {composerMode === 'outing' && !selectedOutingId && (
                <View style={{ paddingHorizontal: 16, paddingTop: 10 }}>
                  {outingOptions.length ? (
                    <FlatList
                      horizontal
                      data={outingOptions}
                      keyExtractor={o => String(o.id)}
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ gap: 8, paddingVertical: 6 }}
                      renderItem={({ item: o }) => {
                        const { phase } = computeOutingPostPhase(o, {
                          userId: currentUserId,
                          uid: session?.user?.id,
                          status: getOutingStatus(o.id, currentUserId),
                        });
                        return (
                          <Pressable
                            onPress={() => setSelectedOutingId(o.id)}
                            style={{ width: 190, padding: 12, backgroundColor: t.surface, borderRadius: 12, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, gap: 3 }}
                          >
                            <Sans size={10} weight="700" color={t.textMute} style={{ letterSpacing: 0.6 }}>
                              {phase === 'post' ? 'RECAP · +20 XP' : 'PRE-OUTING'}
                            </Sans>
                            <Syne size={13} style={{ color: t.text }} numberOfLines={1}>
                              {o.title}
                            </Syne>
                            <Sans size={12} color={t.textMute}>
                              {o.date} · {o.time}
                            </Sans>
                          </Pressable>
                        );
                      }}
                    />
                  ) : (
                    <Sans size={13} color={t.textMute}>
                      No upcoming outings.
                    </Sans>
                  )}
                </View>
              )}
            </ScrollView>

            <View style={{ borderTopWidth: 2, borderTopColor: t.borderHi, backgroundColor: t.surface, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Choose media"
                  disabled={isPickingMedia || isPublishing}
                  onPress={() => void chooseMedia('library')}
                  style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 2, borderBottomWidth: 3, borderColor: t.borderHi, backgroundColor: t.surface }}
                >
                  <FeedGlyph name="media" color={t.text} size={18} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Take photo"
                  disabled={isPickingMedia || isPublishing}
                  onPress={() => void chooseMedia('photo')}
                  style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 2, borderBottomWidth: 3, borderColor: t.borderHi, backgroundColor: t.surface }}
                >
                  <FeedGlyph name="camera" color={t.text} size={18} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Record video"
                  disabled={isPickingMedia || isPublishing}
                  onPress={() => void chooseMedia('video')}
                  style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 2, borderBottomWidth: 3, borderColor: t.borderHi, backgroundColor: t.surface }}
                >
                  <FeedGlyph name="video" color={t.text} size={18} />
                </Pressable>
                {selectedMedia && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Toggle location"
                    disabled={isPublishing}
                    onPress={() => {
                      if (geoStatus === 'ready' || geoStatus === 'locating') {
                        ++geoRevision.current;
                        setArea(undefined);
                        setGeoStatus('off');
                      } else void locateAttachment();
                    }}
                    style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 2, borderBottomWidth: 3, borderColor: t.borderHi, backgroundColor: area ? t.invBg : t.surface }}
                  >
                    <FeedGlyph name="pin" color={area ? t.inv : t.text} size={18} />
                  </Pressable>
                )}
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Tag outing"
                    disabled={isPublishing}
                    onPress={() => {
                      setComposerMode(composerMode === 'outing' ? 'post' : 'outing');
                      setSelectedOutingId(null);
                    }}
                    style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 2, borderBottomWidth: 3, borderColor: t.borderHi, backgroundColor: composerMode === 'outing' ? t.invBg : t.surface }}
                  >
                    <FeedGlyph name="calendar" color={composerMode === 'outing' ? t.inv : t.text} size={18} />
                  </Pressable>
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {composerMode !== 'outing' && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Choose activity"
                    disabled={isPublishing}
                    onPress={() => setShowFeedActivityPicker(true)}
                    style={{ paddingHorizontal: 10, minHeight: 34, justifyContent: 'center', borderRadius: 8, borderWidth: 2, borderBottomWidth: 3, borderColor: t.borderHi, backgroundColor: t.surface, maxWidth: 110 }}
                  >
                    <Sans size={11} weight="700" color={t.text} numberOfLines={1}>
                      {activityCatalog.find(a => a.id === selectedActivity)?.label || 'Activity'}
                    </Sans>
                  </Pressable>
                )}
                <Sans size={11} weight="700" color={draft.length >= 480 ? t.danger : t.textMute}>
                    {draft.length}/500
                  </Sans>
              </View>
            </View>

            <AppDialog
              inline
              visible={discardPromptVisible}
              title="Save draft?"
              message="Keep your unsent post draft for later or discard it?"
              onDismiss={() => setDiscardPromptVisible(false)}
              buttons={[
                { text: 'Keep draft', onPress: () => { setComposeVisible(false); setComposerError(''); } },
                { text: 'Discard', style: 'destructive', onPress: () => { setComposeVisible(false); resetComposer(); } },
                { text: 'Cancel', style: 'cancel' },
              ]}
            />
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
        </SafeAreaProvider>
      </Modal>

      <Modal visible={consentVisible} transparent animationType="none" onRequestClose={() => { if (!joining) setConsentVisible(false); }}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'center', padding: 20 }}>
          <View style={{ backgroundColor: t.bg, borderWidth: 2, borderColor: t.border }}>
            <View style={{ padding: 20, borderBottomWidth: 1, borderBottomColor: t.border }}>
              <Syne size={18} style={{ color: t.text, marginBottom: 8 }}>Confirm</Syne>
              <Sans size={13} color={t.textSub} style={{ lineHeight: 20 }}>Confirm your participation.</Sans>
            </View>
            <View style={{ padding: 20 }}>
              <Pressable onPress={() => setConsentChecked(v => !v)} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 20 }}>
                <View style={{ width: 20, height: 20, borderWidth: 2, borderColor: consentChecked ? t.accent : t.border, backgroundColor: consentChecked ? t.accent : 'transparent', alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
                  {consentChecked ? <Text style={{ color: t.inv, fontSize: 12 }}>✓</Text> : null}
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

      {notice ? (
        <View style={{ position: 'absolute', left: 20, right: 20, bottom: 90, backgroundColor: t.text, borderWidth: 2, borderColor: t.text, padding: 12 }}>
          <Sans size={12} weight="600" color={t.bg}>{notice}</Sans>
        </View>
      ) : null}

      <Modal visible={!!overflowTarget} transparent animationType="none" onRequestClose={() => setOverflowTarget(null)}>
        <Pressable style={[styles.modalBackdrop, { backgroundColor: t.overlay }]} onPress={() => setOverflowTarget(null)}>
          <View style={[styles.sheetCard, { backgroundColor: t.surface, borderColor: t.border }]}>
            {overflowTarget?.isOwnPost ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    const target = overflowTarget.post;
                    setOverflowTarget(null);
                    setEditTarget(target);
                    setEditDraft(target.text || '');
                    setEditError('');
                  }}
                  style={styles.sheetItem}
                >
                  <Sans size={15} weight="600" color={t.text}>Edit post</Sans>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    const target = overflowTarget.post;
                    setOverflowTarget(null);
                    setHiddenPostIds((prev) => ({ ...prev, [target.id]: true }));
                    pushNotice('Hidden from this feed.');
                  }}
                  style={styles.sheetItem}
                >
                  <Sans size={15} weight="600" color={t.text}>Hide from this feed</Sans>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    const target = overflowTarget.post;
                    setOverflowTarget(null);
                    showAppAlert('Delete post?', 'This cannot be undone.', [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete',
                        style: 'destructive',
                        onPress: () => {
                          void deletePost(target.id, target).then((ok) => {
                            pushNotice(ok ? 'Post deleted.' : 'Could not delete post.');
                          });
                        },
                      },
                    ]);
                  }}
                  style={styles.sheetItem}
                >
                  <Sans size={15} weight="600" color={t.danger}>Delete post</Sans>
                </Pressable>
              </>
            ) : overflowTarget ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    const target = overflowTarget.post;
                    setOverflowTarget(null);
                    toggleSavedPost(target.id);
                    pushNotice(savedPosts.includes(target.id) ? 'Removed from saved.' : 'Post saved.');
                  }}
                  style={styles.sheetItem}
                >
                  <Sans size={15} weight="600" color={t.text}>
                    {savedPosts.includes(overflowTarget.post.id) ? 'Unsave post' : 'Save post'}
                  </Sans>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    const target = overflowTarget.post;
                    setOverflowTarget(null);
                    setHiddenPostIds((prev) => ({ ...prev, [target.id]: true }));
                    pushNotice('Post hidden.');
                  }}
                  style={styles.sheetItem}
                >
                  <Sans size={15} weight="600" color={t.text}>Hide post</Sans>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    const target = overflowTarget.post;
                    setOverflowTarget(null);
                    navigation.navigate('Report', { kind: 'post', target: String(target.id), label: target.user });
                  }}
                  style={styles.sheetItem}
                >
                  <Sans size={15} weight="600" color={t.danger}>Report post</Sans>
                </Pressable>
              </>
            ) : null}
          </View>
        </Pressable>
      </Modal>

      <Modal visible={!!editTarget} transparent animationType="none" onRequestClose={() => { if (!isSavingEdit) { setEditTarget(null); setEditError(''); } }}>
        <View style={[styles.modalBackdrop, { backgroundColor: t.overlay }]}>
          <View style={[styles.sheetCard, { backgroundColor: t.bg, borderColor: t.border, padding: sp.md, gap: sp.sm }]}>
            <Syne size={16} style={{ color: t.text }}>Edit post</Syne>
            <TextInput
              value={editDraft}
              editable={!isSavingEdit}
              onChangeText={(text) => {
                setEditDraft(text);
                if (editError) setEditError('');
              }}
              placeholder="Update your post…"
              placeholderTextColor={t.textMute}
              multiline
              maxLength={500}
              style={[styles.editInput, { backgroundColor: t.surfaceHigh, color: t.text, borderColor: t.border }]}
            />
            {editError ? <Sans size={12} color={t.danger}>{editError}</Sans> : null}
            <View style={{ flexDirection: 'row', gap: sp.sm }}>
              <NeoBtn full small disabled={isSavingEdit} onPress={() => { setEditTarget(null); setEditError(''); }} style={{ flex: 1 }}>Cancel</NeoBtn>
              <NeoBtn
                full
                small
                invert
                disabled={isSavingEdit || (!editDraft.trim() && !editTarget?.mediaUrl)}
                onPress={async () => {
                  if (!editTarget || isSavingEdit) return;
                  setIsSavingEdit(true);
                  setEditError('');
                  try {
                    const { error } = await updatePost(editTarget.id, editDraft.trim(), editTarget);
                    if (error) {
                      setEditError(error);
                    } else {
                      setEditTarget(null);
                      setEditError('');
                      pushNotice('Post updated.');
                    }
                  } catch {
                    setEditError('Could not update post. Please retry.');
                  } finally {
                    setIsSavingEdit(false);
                  }
                }}
                style={{ flex: 1 }}
              >
                {isSavingEdit ? 'Saving…' : 'Save'}
              </NeoBtn>
            </View>
          </View>
        </View>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  sheetCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  sheetItem: {
    paddingHorizontal: 18,
    paddingVertical: 15,
  },
  editInput: {
    minHeight: 96,
    maxHeight: 180,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    fontFamily: 'DMSans_1',
    textAlignVertical: 'top',
  },
});

