import { LoadingPlaceholder } from '../LoadingPlaceholder.tsx';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Image,
  Modal,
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
import { useTheme } from '../../theme/ThemeContext.tsx';
import { readMediaArea } from '../../features/media/mediaArea.ts';
import { postAreaLabel } from '../../features/media/postMedia.ts';
import {
  deleteStory,
  listStories,
  publishStory,
  validateStoryAsset,
  viewStory,
  type Story,
} from '../../features/feed/stories.ts';
import { FeedGlyph } from './FeedGlyph.tsx';
import { PlaceLink } from '../PlaceLink.tsx';
import { Sans, Syne } from '../Wordmark.tsx';

export function StoryRail({ owner, onOverlayChange, openPicker, onPickerOpened }: { owner: string; onOverlayChange?: (open: boolean) => void; openPicker?: boolean; onPickerOpened?: () => void }) {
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
  const request = useRef(0);
  const activeViewRequest = useRef(0);
  const locking = useRef(false);
  const overlayOpen = !!(active || draft);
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
    const timer = setTimeout(() => {
      setActive(undefined);
      void reload();
    }, Math.max(0, Date.parse(active.expires_at) - Date.now()));
    return () => clearTimeout(timer);
  }, [active, reload]);
  const close = () => {
    if (locking.current) return;
    ++activeViewRequest.current;
    setDraft(undefined);
    setActive(undefined);
    setUrl('');
    setConfirm(false);
    setError('');
    setArea('');
  };
  const open = async (story: Story) => {
    const seq = ++activeViewRequest.current;
    setError('');
    setConfirm(false);
    setUrl('');
    setPaused(false);
    setActive(story);
    try {
      const result = await viewStory(story.id);
      if (activeViewRequest.current === seq) setUrl(result.url);
    } catch {
      if (activeViewRequest.current === seq)
        setError('This story is unavailable.');
    }
  };
  const pick = useCallback(async (source: MediaSource) => {
    if (locking.current) return;
    locking.current = true;
    setChoosing(false);
    setError('');
    try {
      const selection = await pickComposerMedia(source, {
        maxWidth: 1600, maxHeight: 1600, quality: 0.8, videoQuality: 'medium', formatAsMp4: true,
      });
      if (selection.didCancel) return;
      const asset = selection.assets?.[0];
      if (!asset || selection.errorCode)
        throw new Error('Could not open the media library.');
      validateStoryAsset(asset);
      setArea('');
      setPaused(false);
      setDraft(asset);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not select media.');
    } finally {
      locking.current = false;
    }
  }, []);
  useEffect(() => {
    if (openPicker) {
      onPickerOpened?.();
      setChoosing(true);
    }
  }, [openPicker, onPickerOpened]);
  const save = async () => {
    if (locking.current || (!draft && !active)) return;
    locking.current = true;
    setBusy(true);
    setError('');
    try {
      if (draft) {
        setPercent(null);
        await publishStory(owner, draft, area || undefined, setPercent);
      } else if (active?.author_id === owner && confirm)
        await deleteStory(active.id);
      setDraft(undefined);
      setActive(undefined);
      setConfirm(false);
      setArea('');
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      locking.current = false;
      setBusy(false);
    }
  };
  const authors = new Map<string, Story>();
  for (const story of stories)
    if (!authors.has(story.author_id)) authors.set(story.author_id, story);
  const next = active
    ? stories[stories.findIndex(s => s.id === active.id) + 1]
    : undefined;
  const source = draft?.uri || url;
  const isVideo = draft
    ? draft.type?.startsWith('video/')
    : active?.kind === 'video';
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
            <View style={styles.bar}>
              <Syne size={18} style={{ color: t.text, flex: 1 }}>
                {draft ? 'New story' : active?.author_name}
              </Syne>
              <Pressable
                accessibilityRole="button"
                onPress={close}
                disabled={busy}
                style={styles.action}
              >
                <Sans size={14} color={t.text}>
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
              {source && overlayOpen && focused ? (
                isVideo ? (
                  <>
                    <BoundedVideo
                      key={source}
                      uri={source}
                      resizeMode="contain"
                      controls={false}
                      muted={muted}
                      paused={paused || busy || confirm}
                      repeat={!!draft}
                      onEnd={() => {
                        if (!draft && !locking.current && !confirm)
                          next ? void open(next) : close();
                      }}
                      style={StyleSheet.absoluteFill}
                      onError={() => setError('Could not play this video.')}
                    />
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
                  <Image
                    resizeMethod="resize"
                    source={{ uri: source }}
                    resizeMode="contain"
                    style={StyleSheet.absoluteFill}
                    onError={() => setError('Could not open this photo.')}
                  />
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
                    disabled={busy}
                    style={[styles.action, { backgroundColor: t.invBg }]}
                  >
                    <Sans size={14} color={t.inv}>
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
