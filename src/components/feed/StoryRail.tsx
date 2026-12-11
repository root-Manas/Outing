import { LoadingPlaceholder } from '../LoadingPlaceholder.tsx';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  Image,
  Modal,
  NativeModules,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { pickComposerMedia, type MediaSource } from '../../features/media/captureMedia.ts';
import { MediaSourceOptions } from '../MediaSourceOptions.tsx';
import type { Asset } from 'react-native-image-picker';
import { BoundedVideo } from './BoundedVideo.tsx';
import { PostPhotoEditor } from './PostPhotoEditor.tsx';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { readMediaArea } from '../../features/media/mediaArea.ts';
import {
  photoFilterMatrix,
  postAreaLabel,
  type CropRegion,
  type PostPhotoFilter,
} from '../../features/media/postMedia.ts';
import {
  deleteStory,
  listStories,
  publishStory,
  useStoryViewers,
  validateStoryAsset,
  viewStory,
  type Story,
} from '../../features/feed/stories.ts';
import { FeedGlyph } from './FeedGlyph.tsx';
import { PlaceLink } from '../PlaceLink.tsx';
import { Sans, Syne } from '../Wordmark.tsx';

export function StoryRail({ owner, onOverlayChange, openPicker, onPickerOpened, refreshKey }: { owner: string; onOverlayChange?: (open: boolean) => void; openPicker?: boolean; onPickerOpened?: () => void; refreshKey?: number }) {
  const { t } = useTheme();
  const focused = useIsFocused();
  const [stories, setStories] = useState<Story[]>([]);
  const [draft, setDraft] = useState<Asset>();
  const [active, setActive] = useState<Story>();
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [percent, setPercent] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [error, setError] = useState('');
  const [area, setArea] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [progress, setProgress] = useState(0);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [showViewers, setShowViewers] = useState(false);
  const [editingPhoto, setEditingPhoto] = useState(false);
  const [cropMode, setCropMode] = useState(false);
  const [draftFilter, setDraftFilter] = useState<PostPhotoFilter>('Original');
  const [draftCrop, setDraftCrop] = useState<CropRegion>({ x: 0, y: 0, width: 1, height: 1 });
  const [draftPreview, setDraftPreview] = useState('');
  const [editorBusy, setEditorBusy] = useState(false);
  const request = useRef(0);
  const activeViewRequest = useRef(0);
  const locking = useRef(false);
  const longPressed = useRef(false);
  const mounted = useRef(true);
  const draftUriRef = useRef<string | undefined>(undefined);
  const editorBusyRef = useRef(false);
  draftUriRef.current = draft?.uri;
  useEffect(() => () => {
    mounted.current = false;
  }, []);
  const overlayOpen = !!(active || draft);
  const viewerReceiptsEnabled = false;
  const {
    viewers,
    count: viewerCount,
    error: viewerError,
    reload: reloadViewers,
  } = useStoryViewers(
    active?.id,
    viewerReceiptsEnabled && !draft && !!active && active.author_id === owner,
  );
  useEffect(() => {
    onOverlayChange?.(overlayOpen);
    return () => onOverlayChange?.(false);
  }, [onOverlayChange, overlayOpen]);
  const reload = useCallback(async () => {
    const seq = ++request.current;
    try {
      const { stories: items } = await listStories();
      if (seq === request.current) {
        setStories(items.filter(s => Date.parse(s.expires_at) > Date.now()));
        setActive(previous =>
          previous && items.some(s => s.id === previous.id)
            ? previous
            : undefined,
        );
        setLoaded(true);
      }
    } catch {
      if (seq === request.current) setLoaded(false);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void reload();
      const timer = setInterval(() => {
        if (AppState.currentState === 'active') void reload();
      }, 60000);
      const sub = AppState.addEventListener('change', state => {
        if (state === 'active') void reload();
      });
      return () => {
        ++request.current;
        ++activeViewRequest.current;
        clearInterval(timer);
        sub.remove();
      };
    }, [reload]),
  );
  useEffect(() => {
    if (!draft) return;
    let mounted = true;
    void readMediaArea()
      .then(point => {
        if (mounted && point) setArea(postAreaLabel(point));
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [draft]);
  useEffect(() => {
    if (!active) return;
    const expiresMs = Date.parse(active.expires_at);
    if (!Number.isFinite(expiresMs)) return;
    const timer = setTimeout(() => {
      setActive(undefined);
      void reload();
    }, Math.max(0, expiresMs - Date.now()));
    return () => clearTimeout(timer);
  }, [active, reload]);
  const close = useCallback(() => {
    if (locking.current) return;
    ++activeViewRequest.current;
    setDraft(undefined);
    setActive(undefined);
    setUrl('');
    setConfirm(false);
    setError('');
    setArea('');
    setProgress(0);
    setImageLoaded(false);
    setShowViewers(false);
    setEditingPhoto(false);
    setDraftFilter('Original');
    setDraftCrop({ x: 0, y: 0, width: 1, height: 1 });
    setDraftPreview('');
  }, []);
  const open = useCallback(async (story: Story) => {
    const seq = ++activeViewRequest.current;
    setError('');
    setConfirm(false);
    setUrl('');
    setPaused(false);
    setProgress(0);
    setImageLoaded(false);
    setShowViewers(false);
    setActive(story);
    try {
      const result = await viewStory(story.id);
      if (mounted.current && activeViewRequest.current === seq)
        setUrl(result.url);
    } catch {
      if (mounted.current && activeViewRequest.current === seq)
        setError('This story is unavailable.');
    }
  }, []);
  const pick = useCallback(async (source: MediaSource) => {
    if (locking.current) return;
    locking.current = true;
    setChoosing(false);
    setError('');
    try {
      const selection = await pickComposerMedia(source, {
        maxWidth: 1600, maxHeight: 1600, quality: 0.8, videoQuality: 'medium', formatAsMp4: true,
      });
      if (!mounted.current || selection.didCancel) return;
      const asset = selection.assets?.[0];
      if (!asset || selection.errorCode)
        throw new Error('Could not open the media library.');
      validateStoryAsset(asset);
      setArea('');
      setPaused(false);
      setEditingPhoto(false);
      setDraftFilter('Original');
      setDraftCrop({ x: 0, y: 0, width: 1, height: 1 });
      setDraftPreview('');
      setDraft(asset);
    } catch (e) {
      if (mounted.current)
        setError(e instanceof Error ? e.message : 'Could not select media.');
    } finally {
      locking.current = false;
    }
  }, []);
  useEffect(() => {
    if (refreshKey) void reload();
  }, [refreshKey, reload]);
  useEffect(() => {
    if (openPicker) {
      onPickerOpened?.();
      setChoosing(true);
    }
  }, [openPicker, onPickerOpened]);
  const save = async () => {
    if (locking.current || editorBusyRef.current || editorBusy || cropMode || (!draft && !active)) return;
    locking.current = true;
    setBusy(true);
    setError('');
    try {
      if (draft) {
        setPercent(null);
        await publishStory(owner, draft, area || undefined, setPercent, {
          filter: draftFilter,
          crop: draftCrop,
        });
      } else if (active?.author_id === owner && confirm)
        await deleteStory(active.id);
      if (!mounted.current) return;
      setDraft(undefined);
      setActive(undefined);
      setConfirm(false);
      setArea('');
      await reload();
    } catch (e) {
      if (mounted.current)
        setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      locking.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const authors = new Map<string, Story>();
  for (const story of stories)
    if (!authors.has(story.author_id)) authors.set(story.author_id, story);
  const authorStories = useMemo(
    () => (active ? stories.filter(s => s.author_id === active.author_id) : []),
    [active, stories],
  );
  const activeAuthorIndex = active
    ? authorStories.findIndex(s => s.id === active.id)
    : -1;
  const prev = activeAuthorIndex > 0 ? authorStories[activeAuthorIndex - 1] : undefined;
  const next = activeAuthorIndex >= 0 ? authorStories[activeAuthorIndex + 1] : undefined;
  const source = draft ? draftPreview || draft.uri : url;
  const isVideo = draft
    ? draft.type?.startsWith('video/')
    : active?.kind === 'video';
  const storyPaused = paused || busy || confirm || showViewers;

  useEffect(() => {
    if (draft || !active || !url || error || storyPaused || !focused) return;
    if (!isVideo && !imageLoaded) return;
    const durationMs = isVideo ? (active.duration_seconds ?? 15) * 1000 : 5000;
    const stepMs = 50;
    const timer = setInterval(() => {
      setProgress(p => {
        const nextProgress = p + stepMs / durationMs;
        if (nextProgress >= 1) {
          clearInterval(timer);
          if (!isVideo && !locking.current) {
            if (next) void open(next);
            else close();
          }
          return 1;
        }
        return nextProgress;
      });
    }, stepMs);
    return () => clearInterval(timer);
  }, [active, close, draft, error, focused, imageLoaded, isVideo, next, open, storyPaused, url]);

  const handleEditDraftPhoto = useCallback(
    async (filter: PostPhotoFilter, crop: CropRegion): Promise<boolean> => {
      const targetUri = draft?.uri;
      if (!targetUri) return false;
      editorBusyRef.current = true;
      setEditorBusy(true);
      try {
        const uri: string = await NativeModules.OutingPostMedia.edit(
          targetUri,
          photoFilterMatrix(filter),
          crop.x,
          crop.y,
          crop.width,
          crop.height,
          false,
        );
        if (!mounted.current || draftUriRef.current !== targetUri) {
          NativeModules.OutingPostMedia.discard(uri);
          return false;
        }
        setDraftFilter(filter);
        setDraftCrop(crop);
        setDraftPreview(uri);
        return true;
      } catch {
        if (mounted.current && draftUriRef.current === targetUri)
          setError('Could not edit this photo.');
        return false;
      } finally {
        editorBusyRef.current = false;
        if (mounted.current) setEditorBusy(false);
      }
    },
    [draft?.uri],
  );
  return (
    <View style={{ marginBottom: 18 }}>
      <Syne size={18} style={{ color: t.text, marginBottom: 10 }}>
        Stories
      </Syne>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 12 }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add a story"
          onPress={() => setChoosing(value => !value)}
          style={styles.tile}
        >
          <View
            style={[
              styles.circle,
              { backgroundColor: t.surfaceHigh, borderColor: t.border },
            ]}
          >
            <Text style={{ color: t.text, fontSize: 26 }}>+</Text>
          </View>
          <Sans size={11} color={t.text}>
            Add story
          </Sans>
        </Pressable>
        {Array.from(authors.values()).map(s => (
          <Pressable
            key={s.author_id}
            onPress={() => void open(s)}
            style={styles.tile}
            accessibilityRole="button"
            accessibilityLabel={`View ${s.author_name}'s story`}
          >
            <View
              style={[
                styles.circle,
                { borderColor: t.accent, backgroundColor: t.surface },
              ]}
            >
              {s.avatar_url ? (
                <Image resizeMethod="resize" source={{ uri: s.avatar_url }} style={styles.avatar} />
              ) : (
                <Syne size={18} style={{ color: t.text }}>
                  {s.author_name.slice(0, 2).toUpperCase()}
                </Syne>
              )}
            </View>
            <Sans size={11} numberOfLines={1} color={t.text}>
              {s.author_id === owner ? 'Your story' : s.author_name}
            </Sans>
          </Pressable>
        ))}
      </ScrollView>
      {choosing && (
        <View style={{ marginTop: 8 }}>
          <MediaSourceOptions choose={source => { void pick(source); }} />
        </View>
      )}
      {!loaded && !stories.length && (
        <Pressable accessibilityRole="button" onPress={() => void reload()}>
          <Sans size={12} color={t.textMute}>
            Refresh stories
          </Sans>
        </Pressable>
      )}
      {!draft && !active && !!error && (
        <Sans size={13} color={t.danger}>
          {error}
        </Sans>
      )}
      <Modal
        visible={!!draft || !!active}
        animationType="none"
        presentationStyle="fullScreen"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={close}
      >
        <SafeAreaProvider style={{ backgroundColor: t.bg }}>
          <SafeAreaView style={[styles.viewer, { backgroundColor: t.bg }]}>
            {!draft && authorStories.length > 0 && (
              <View style={styles.progressRow} accessibilityLabel="Story progress">
                {authorStories.map((s, i) => {
                  const pct =
                    i < activeAuthorIndex
                      ? 1
                      : i === activeAuthorIndex
                      ? progress
                      : 0;
                  return (
                    <View
                      key={s.id}
                      style={[styles.progressTrack, { backgroundColor: t.border }]}
                    >
                      <View
                        style={[
                          styles.progressFill,
                          {
                            backgroundColor: t.text,
                            width: `${Math.round(pct * 100)}%`,
                          },
                        ]}
                      />
                    </View>
                  );
                })}
              </View>
            )}
            <View style={styles.bar}>
              <Syne size={18} style={{ color: t.text, flex: 1 }}>
                {draft ? 'New story' : active?.author_name}
              </Syne>
              {draft && !isVideo && !!draft.uri && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setEditingPhoto(v => !v)}
                  disabled={busy || cropMode}
                  style={[styles.action, { borderRadius: 8, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, backgroundColor: t.surface, paddingHorizontal: 12 }]}
                >
                  <Sans size={13} weight="700" color={t.text}>
                    {editingPhoto ? 'Done editing' : 'Edit'}
                  </Sans>
                </Pressable>
              )}
              <Pressable
                accessibilityRole="button"
                onPress={close}
                disabled={busy}
                style={[styles.action, { borderRadius: 8, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, backgroundColor: t.surface, paddingHorizontal: 12 }]}
              >
                <Sans size={13} weight="700" color={t.text}>
                  Close
                </Sans>
              </Pressable>
            </View>
            <View
              style={{
                flex: 1,
                justifyContent: 'center',
                backgroundColor: t.surface,
              }}
            >
              {draft && !isVideo && editingPhoto && draft.uri ? (
                <PostPhotoEditor
                  source={draft.uri}
                  preview={draftPreview || draft.uri}
                  aspect={
                    draft.width && draft.height
                      ? draft.width / draft.height
                      : 0.75
                  }
                  filter={draftFilter}
                  crop={draftCrop}
                  busy={editorBusy}
                  onCropModeChange={setCropMode}
                  onEdit={handleEditDraftPhoto}
                />
              ) : source && overlayOpen && focused ? (
                isVideo ? (
                  <>
                    <BoundedVideo
                      key={source}
                      uri={source}
                      resizeMode="contain"
                      controls={false}
                      muted={muted}
                      paused={storyPaused}
                      repeat={!!draft}
                      onEnd={() => {
                        if (!draft && !locking.current && !confirm)
                          next ? void open(next) : close();
                      }}
                      style={StyleSheet.absoluteFill}
                      onError={() => setError('Could not play this video.')}
                    />
                    {!draft && (
                      <View pointerEvents="box-none" style={styles.tapZones}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Previous story"
                          style={styles.tapLeft}
                          onLongPress={() => {
                            longPressed.current = true;
                            setPaused(true);
                          }}
                          onPressOut={() => {
                            if (longPressed.current) {
                              longPressed.current = false;
                              setPaused(false);
                            }
                          }}
                          onPress={() => {
                            if (prev) void open(prev);
                          }}
                        />
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Next story"
                          style={styles.tapRight}
                          onLongPress={() => {
                            longPressed.current = true;
                            setPaused(true);
                          }}
                          onPressOut={() => {
                            if (longPressed.current) {
                              longPressed.current = false;
                              setPaused(false);
                            }
                          }}
                          onPress={() => {
                            if (next) void open(next);
                            else close();
                          }}
                        />
                      </View>
                    )}
                    <View pointerEvents="box-none" style={styles.videoActions}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={
                          paused ? 'Play story' : 'Pause story'
                        }
                        style={styles.videoButton}
                        onPress={() => setPaused(v => !v)}
                      >
                        <FeedGlyph
                          name={paused ? 'play' : 'pause'}
                          color="#fff"
                          size={18}
                        />
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={
                          muted ? 'Unmute story' : 'Mute story'
                        }
                        style={styles.videoButton}
                        onPress={() => setMuted(v => !v)}
                      >
                        <FeedGlyph
                          name={muted ? 'muted' : 'sound'}
                          color="#fff"
                          size={18}
                        />
                      </Pressable>
                    </View>
                  </>
                ) : (
                  <>
                    <Image
                      resizeMethod="resize"
                      source={{ uri: source }}
                      resizeMode="contain"
                      style={StyleSheet.absoluteFill}
                      onLoad={() => setImageLoaded(true)}
                      onError={() => setError('Could not open this photo.')}
                    />
                    {!draft && (
                      <View pointerEvents="box-none" style={styles.tapZones}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Previous story"
                          style={styles.tapLeft}
                          onLongPress={() => {
                            longPressed.current = true;
                            setPaused(true);
                          }}
                          onPressOut={() => {
                            if (longPressed.current) {
                              longPressed.current = false;
                              setPaused(false);
                            }
                          }}
                          onPress={() => {
                            if (prev) void open(prev);
                          }}
                        />
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Next story"
                          style={styles.tapRight}
                          onLongPress={() => {
                            longPressed.current = true;
                            setPaused(true);
                          }}
                          onPressOut={() => {
                            if (longPressed.current) {
                              longPressed.current = false;
                              setPaused(false);
                            }
                          }}
                          onPress={() => {
                            if (next) void open(next);
                            else close();
                          }}
                        />
                      </View>
                    )}
                  </>
                )
              ) : (
                !error && <LoadingPlaceholder compact label="Loading story" />
              )}
            </View>
            {!!(draft ? area : active?.area) && (
              <View style={[styles.bar, { justifyContent: 'space-between' }]}>
                <PlaceLink
                  value={draft ? area : active?.area}
                  size={13}
                  color={t.textSub}
                />
                {draft && !busy && (
                  <Pressable
                    onPress={() => setArea('')}
                    accessibilityRole="button"
                  >
                    <Sans size={13} color={t.text}>
                      Remove place
                    </Sans>
                  </Pressable>
                )}
              </View>
            )}
            {!!error && (
              <Sans size={13} color={t.danger}>
                {error}
              </Sans>
            )}
            <View style={styles.bar}>
              {draft ? (
                <>
                  <Sans size={13} color={t.textMute} style={{ flex: 1 }}>
                    Visible for 24 hours
                  </Sans>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void save()}
                    disabled={busy || editorBusy || cropMode}
                    style={[styles.action, { backgroundColor: t.invBg, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, paddingHorizontal: 14 }]}
                  >
                    <Sans size={13} weight="700" color={t.inv}>
                      {busy
                        ? percent === null
                          ? 'Preparing…'
                          : percent < 100
                          ? `Uploading ${percent}%`
                          : 'Posting…'
                        : 'Post story'}
                    </Sans>
                  </Pressable>
                </>
              ) : (
                <>
                  {active?.author_id === owner && (
                    <>
                      {viewerReceiptsEnabled && (
                        <Pressable
                          accessibilityRole="button"
                          disabled={busy}
                          style={styles.action}
                          onPress={() => setShowViewers(v => !v)}
                        >
                          <Sans size={14} color={t.text}>
                            {viewerCount} {viewerCount === 1 ? 'viewer' : 'viewers'}
                          </Sans>
                        </Pressable>
                      )}
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        style={styles.action}
                        onPress={() => (confirm ? void save() : setConfirm(true))}
                      >
                        <Sans size={14} color={t.danger}>
                          {busy
                            ? 'Deleting…'
                            : confirm
                            ? 'Confirm delete'
                            : 'Delete'}
                        </Sans>
                      </Pressable>
                    </>
                  )}
                  <View style={{ flex: 1 }} />
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => (next ? void open(next) : close())}
                    style={styles.action}
                  >
                    <Sans size={14} color={t.text}>
                      {next ? 'Next' : 'Done'}
                    </Sans>
                  </Pressable>
                </>
              )}
            </View>
            {viewerReceiptsEnabled && showViewers && !draft && active?.author_id === owner && (
              <View style={[styles.viewerSheet, { backgroundColor: t.surface, borderTopColor: t.border }]}>
                <View style={[styles.bar, { paddingHorizontal: 0, paddingTop: 0 }]}>
                  <Syne size={16} style={{ color: t.text, flex: 1 }}>
                    Viewers ({viewerCount})
                  </Syne>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setShowViewers(false)}
                    style={styles.action}
                  >
                    <Sans size={13} color={t.text}>
                      Close
                    </Sans>
                  </Pressable>
                </View>
                <ScrollView style={{ maxHeight: 180 }}>
                  {viewerError ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <Sans size={13} color={t.danger} style={{ flex: 1 }}>
                        {viewerError}
                      </Sans>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void reloadViewers()}
                        style={styles.action}
                      >
                        <Sans size={13} color={t.text}>
                          Retry
                        </Sans>
                      </Pressable>
                    </View>
                  ) : viewers.length === 0 ? (
                    <Sans size={13} color={t.textMute}>
                      No viewers yet.
                    </Sans>
                  ) : (
                    viewers.map(v => (
                      <View key={v.viewer_id} style={styles.viewerRow}>
                        {v.avatar_url ? (
                          <Image
                            source={{ uri: v.avatar_url }}
                            style={styles.viewerAvatar}
                          />
                        ) : (
                          <View
                            style={[
                              styles.viewerAvatar,
                              { backgroundColor: t.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
                            ]}
                          >
                            <Sans size={12} color={t.text}>
                              {v.viewer_name.slice(0, 2).toUpperCase()}
                            </Sans>
                          </View>
                        )}
                        <Sans size={14} color={t.text} style={{ flex: 1 }}>
                          {v.viewer_name}
                        </Sans>
                      </View>
                    ))
                  )}
                </ScrollView>
              </View>
            )}
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { width: 64, alignItems: 'center', gap: 5 },
  circle: {
    height: 56,
    width: 56,
    borderRadius: 28,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: { width: 48, height: 48, borderRadius: 24 },
  viewer: { flex: 1 },
  progressRow: {
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  progressTrack: {
    flex: 1,
    height: 3,
    borderRadius: 1.5,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 1.5,
  },
  tapZones: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
  },
  tapLeft: {
    flex: 0.35,
  },
  tapRight: {
    flex: 0.65,
  },
  viewerSheet: {
    borderTopWidth: 1,
    padding: 12,
  },
  viewerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  viewerAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  videoActions: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  videoButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#17171bcc',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bar: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 10 },
  action: {
    minHeight: 44,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
});
