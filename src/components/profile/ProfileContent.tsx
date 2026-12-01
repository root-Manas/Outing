import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, Pressable, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { Sans, Syne } from '../Wordmark.tsx';
import { Header } from '../Header.tsx';
import { FeedVideo } from '../feed/FeedVideo.tsx';
import { outingVenue } from '../../features/outings/outingVenue.ts';
import {
  profilePage,
  profileSummary,
  type ProfileItem,
  type ProfileSection,
  type ProfileSummary,
} from '../../features/profile/profileContent.ts';

interface ProfileContentProps {
  viewer?: string | null;
  owner?: string | null;
  header: React.ReactNode;
  onPost: (id: number) => void;
  onOuting: (id: number) => void;
  onPerson: (id: string) => void;
  onMyOutings?: () => void;
  visitorSummary?: ProfileSummary | null;
  onSummaryRefresh?: () => void;
}

function Action({ label, onPress }: { label: string; onPress: () => void }) {
  const { t } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{ minHeight: 44, justifyContent: 'center', alignItems: 'center' }}
    >
      <Sans size={14} weight="600" color={t.accent}>
        {label}
      </Sans>
    </Pressable>
  );
}

function PagedList({
  owner,
  section,
  header,
  open,
  revision = 0,
  onRefresh,
  suspended = false,
  focused = true,
  privateUntilVerified = false,
}: {
  owner: string;
  section: ProfileSection;
  header?: React.ReactElement;
  open: (item: ProfileItem) => void;
  revision?: number;
  onRefresh?: () => void;
  suspended?: boolean;
  focused?: boolean;
  privateUntilVerified?: boolean;
}) {
  const { t } = useTheme();
  const [items, setItems] = useState<ProfileItem[]>([]);
  const [loading, setLoading] = useState(true),
    [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState<number | null>(null);
  const visibleChanged = useRef(({ viewableItems }: { viewableItems: { item: ProfileItem }[] }) => {
    const first = viewableItems.find(({ item }) => item.kind === 'post' && item.video);
    setPlaying(id =>
      viewableItems.some(({ item }) => item.id === id)
        ? id
        : first?.item.kind === 'post'
        ? first.item.id
        : null,
    );
  }).current;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 55, minimumViewTime: 300 }).current;
  const cursor = useRef<ProfileItem | undefined>(undefined);
  const loadedCount = useRef(0);
  const done = useRef(false);
  const busy = useRef(false);
  const generation = useRef(0);
  const [verified, setVerified] = useState(false);
  const [pulling, setPulling] = useState(false);
  const load = useCallback(
    async (refresh = false) => {
      if (!focused || busy.current || (!refresh && done.current)) return;
      const epoch = generation.current;
      let after = refresh ? undefined : cursor.current;
      const target = refresh ? Math.max(20, loadedCount.current) : 20;
      const fetched: ProfileItem[] = [];
      const seen = new Set<ProfileItem['id']>();
      busy.current = true;
      setLoading(true);
      setFailed(false);
      try {
        do {
          const page = await profilePage(owner, section, after);
          if (epoch !== generation.current) return;
          for (const item of page) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              fetched.push(item);
            }
          }
          const last = page[page.length - 1];
          done.current = page.length < 20 || last?.id === after?.id;
          after = last;
        } while (!done.current && fetched.length < target);
        cursor.current = after;
        loadedCount.current = refresh ? fetched.length : loadedCount.current + fetched.length;
        setItems(previous => {
          if (refresh) return fetched;
          const ids = new Set(previous.map(item => item.id));
          return previous.concat(fetched.filter(item => !ids.has(item.id)));
        });
        setVerified(true);
      } catch {
        if (epoch === generation.current) {
          if (refresh) {
            setItems([]);
            cursor.current = undefined;
            loadedCount.current = 0;
            done.current = false;
          }
          setFailed(true);
          setVerified(true);
        }
      } finally {
        if (epoch === generation.current) {
          busy.current = false;
          setLoading(false);
          setPulling(false);
        }
      }
    },
    [owner, section, focused],
  );
  useEffect(() => {
    const epoch = generation.current;
    busy.current = false;
    if (focused) void load(true);
    else {
      setVerified(false);
      setPulling(false);
      setPlaying(null);
    }
    return () => {
      generation.current = epoch + 1;
    };
  }, [load, focused, revision]);
  const date = (stamp: string) =>
    new Date(stamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  return (
    <FlatList
      data={items}
      keyExtractor={item => String(item.id)}
      ListHeaderComponent={header}
      initialNumToRender={5}
      windowSize={7}
      onRefresh={
        onRefresh
          ? () => {
              setPulling(true);
              onRefresh();
            }
          : undefined
      }
      refreshing={pulling && focused}
      style={privateUntilVerified && !verified ? { opacity: 0 } : undefined}
      pointerEvents={privateUntilVerified && !verified ? 'none' : 'auto'}
      importantForAccessibility={privateUntilVerified && !verified ? 'no-hide-descendants' : 'auto'}
      onEndReached={() => {
        if (!failed) void load();
      }}
      onEndReachedThreshold={0.3}
      viewabilityConfig={viewabilityConfig}
      onViewableItemsChanged={visibleChanged}
      contentContainerStyle={{ paddingBottom: 80 }}
      renderItem={({ item }) => {
        const row = {
          paddingHorizontal: 18,
          paddingVertical: 14,
          borderBottomWidth: 1,
          borderBottomColor: t.border,
        };
        if (item.kind === 'person')
          return (
            <Pressable
              accessibilityRole="button"
              onPress={() => open(item)}
              style={[row, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}
            >
              <View
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 21,
                  backgroundColor: t.surfaceHigh,
                  justifyContent: 'center',
                  alignItems: 'center',
                  overflow: 'hidden',
                }}
              >
                {item.avatar ? (
                  <Image source={{ uri: item.avatar }} style={{ width: 42, height: 42 }} />
                ) : (
                  <Sans color={t.text}>{item.name.slice(0, 1)}</Sans>
                )}
              </View>
              <View>
                <Sans weight="700" color={t.text}>
                  {item.name}
                </Sans>
                {!!item.username && <Sans color={t.textMute}>@{item.username}</Sans>}
              </View>
            </Pressable>
          );
        if (item.kind === 'outing')
          return (
            <Pressable accessibilityRole="button" onPress={() => open(item)} style={[row, { gap: 4 }]}>
              <Sans size={12} color={t.textMute}>
                {date(item.stamp)} · Hosted
              </Sans>
              <Syne color={t.text} size={18}>
                {item.title}
              </Syne>
              {!!item.place && <Sans color={t.textSub}>{outingVenue(item.place).label}</Sans>}
              <Sans size={12} color={t.textMute}>
                {item.going}
                {item.max ? ' / ' + item.max : ''} going{item.status === 'cancelled' ? ' · Cancelled' : ''}
              </Sans>
            </Pressable>
          );
        return (
          <View style={[row, { gap: 8 }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={'Open post from ' + date(item.stamp)}
              onPress={() => open(item)}
              style={{ gap: 8 }}
            >
              <Sans size={12} color={t.textMute}>
                {date(item.stamp)}
              </Sans>
              {!!item.text && (
                <Sans size={16} color={t.text} style={{ lineHeight: 23 }}>
                  {item.text}
                </Sans>
              )}
              {!!item.media && !item.video && (
                <Image
                  resizeMode="contain"
                  resizeMethod="resize"
                  source={{ uri: item.media }}
                  style={{
                    width: '100%',
                    aspectRatio: 1.4,
                    borderRadius: 14,
                    backgroundColor: t.surfaceHigh,
                  }}
                />
              )}
            </Pressable>
            {!!item.media && item.video && (
              <FeedVideo
                key={item.media}
                uri={item.media}
                startPaused
                active={focused && !suspended && playing === item.id}
                onActivate={() => setPlaying(item.id)}
              />
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => open(item)}
              style={{ minHeight: 40, justifyContent: 'center' }}
            >
              <Sans size={12} color={t.textMute}>
                {item.likes} likes · {item.comments} comments
              </Sans>
            </Pressable>
          </View>
        );
      }}
      ListFooterComponent={
        loading ? (
          <ActivityIndicator
            accessibilityLabel={'Loading ' + section.toLowerCase()}
            color={t.textMute}
            style={{ margin: 18 }}
          />
        ) : failed ? (
          <Action label={'Couldn’t load ' + section.toLowerCase() + '. Retry'} onPress={() => void load()} />
        ) : !items.length ? (
          <Sans color={t.textMute} style={{ padding: 20 }}>
            {section === 'Following'
              ? 'Not following anyone yet.'
              : section === 'Outings'
              ? 'No hosted outings yet.'
              : 'No ' + section.toLowerCase() + ' yet.'}
          </Sans>
        ) : null
      }
    />
  );
}

export function ProfileContent(props: ProfileContentProps) {
  const focused = useIsFocused();
  if (!props.owner || !props.viewer) return <>{props.header}</>;
  return (
    <Content
      key={JSON.stringify([props.viewer, props.owner])}
      {...props}
      owner={props.owner}
      focused={focused}
    />
  );
}

function Content({
  owner,
  viewer,
  header,
  onPost,
  onOuting,
  onPerson,
  onMyOutings,
  visitorSummary,
  onSummaryRefresh,
  focused,
}: ProfileContentProps & { owner: string; focused: boolean }) {
  const { t } = useTheme();
  const [section, setSection] = useState<'Posts' | 'Outings'>('Posts');
  const [connections, setConnections] = useState<'Followers' | 'Following' | null>(null);
  const [localSummary, setSummary] = useState<ProfileSummary | null>(null);
  const [failed, setFailed] = useState(false),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    setSummary(null);
    if (!focused || visitorSummary !== undefined) return;
    void profileSummary(owner)
      .then(data => {
        if (active) setSummary(data);
      })
      .catch(() => {
        if (active) {
          setSummary(null);
          setFailed(true);
        }
      });
    return () => {
      active = false;
    };
  }, [focused, owner, revision, visitorSummary]);
  const summary = visitorSummary === undefined ? localSummary : visitorSummary;
  const refresh = () => {
    setRevision(v => v + 1);
    onSummaryRefresh?.();
  };
  const open = (item: ProfileItem) => {
    if (item.kind === 'post') onPost(item.id);
    else if (item.kind === 'outing') onOuting(item.id);
    else {
      setConnections(null);
      onPerson(item.id);
    }
  };
  const listHeader = (
    <View>
      {header}
      {summary && (
        <View
          style={{
            paddingHorizontal: 18,
            flexDirection: 'row',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 16,
          }}
        >
          {(['Followers', 'Following'] as const).map(kind =>
            owner !== viewer ? (
              <Sans key={kind} weight="700" color={t.text}>
                {kind === 'Followers' ? summary.followers_count : summary.following_count}{' '}
                {kind.toLowerCase()}
              </Sans>
            ) : (
              <Pressable
                key={kind}
                accessibilityRole="button"
                onPress={() => setConnections(kind)}
                style={{ minHeight: 44, justifyContent: 'center' }}
              >
                <Sans weight="700" color={t.text}>
                  {kind === 'Followers' ? summary.followers_count : summary.following_count}{' '}
                  {kind.toLowerCase()}
                </Sans>
              </Pressable>
            ),
          )}
          {Number.isFinite(Date.parse(summary.joined_at)) && (
            <Sans size={12} color={t.textMute}>
              Joined {new Date(summary.joined_at).getFullYear()}
            </Sans>
          )}
        </View>
      )}
      {failed && <Action label="Retry profile stats" onPress={refresh} />}
      <View
        style={{
          flexDirection: 'row',
          paddingHorizontal: 18,
          borderBottomWidth: 1,
          borderColor: t.border,
          gap: 20,
        }}
      >
        {(['Posts', 'Outings'] as const).map(tab => (
          <Pressable
            key={tab}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === section }}
            onPress={() => setSection(tab)}
            style={{
              minHeight: 48,
              justifyContent: 'center',
              borderBottomWidth: 2,
              borderColor: section === tab ? t.accent : 'transparent',
            }}
          >
            <Sans weight="700" color={section === tab ? t.text : t.textMute}>
              {tab}
              {summary ? '  ' + (tab === 'Posts' ? summary.posts_count : summary.hosted_count) : ''}
            </Sans>
          </Pressable>
        ))}
      </View>
      {section === 'Outings' && onMyOutings && <Action label="Manage my outings" onPress={onMyOutings} />}
    </View>
  );
  return (
    <>
      <PagedList
        key={section}
        owner={owner}
        section={section}
        header={listHeader}
        open={open}
        revision={revision}
        onRefresh={refresh}
        suspended={!!connections}
        focused={focused}
        privateUntilVerified={owner !== viewer}
      />
      {connections && focused && (
        <Modal visible animationType="none" onRequestClose={() => setConnections(null)}>
          <View style={{ flex: 1, backgroundColor: t.bg }}>
            <Header title={connections} back onBack={() => setConnections(null)} showNotification={false} />
            <PagedList owner={owner} section={connections} open={open} />
          </View>
        </Modal>
      )}
    </>
  );
}
