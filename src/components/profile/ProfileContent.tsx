import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, PanResponder, Pressable, TextInput, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { Sans, Syne } from '../Wordmark.tsx';
import { Header } from '../Header.tsx';
import { LoadingPlaceholder } from '../LoadingPlaceholder.tsx';
import { NeoCard } from '../NeoCard.tsx';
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
  renderHeader?: (info: {
    summary: ProfileSummary | null;
    openConnections: (kind: 'Followers' | 'Following') => void;
  }) => React.ReactNode;
  onPost: (id: number) => void;
  onOuting: (id: number) => void;
  onPerson: (id: string) => void;
  onMyOutings?: () => void;
  visitorSummary?: ProfileSummary | null;
  onSummaryRefresh?: () => void;
  showExtendedTabs?: boolean;
  attendedCount?: number;
  attendedFallback?: ProfileItem[];
  savedItems?: ProfileItem[];
  tabRequest?: { tab: 'Posts' | 'Hosted' | 'Attended' | 'Saved'; seq: number };
  onTabChange?: (tab: 'Posts' | 'Hosted' | 'Attended' | 'Saved') => void;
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

function renderProfileRow({
  item,
  t,
  date,
  open,
  focused,
  suspended,
  playing,
  setPlaying,
  outingRole = 'Hosted',
}: {
  item: ProfileItem;
  t: any;
  date: (stamp: string) => string;
  open: (item: ProfileItem) => void;
  focused: boolean;
  suspended: boolean;
  playing: number | null;
  setPlaying: (id: number) => void;
  outingRole?: string;
}) {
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
      <View style={{ paddingHorizontal: 18, paddingTop: 12 }}>
        <NeoCard onPress={() => open(item)} style={{ padding: 14, gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: t.invBg }}>
              <Sans size={11} weight="700" color={t.inv}>{date(item.stamp)}</Sans>
            </View>
            <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: t.surfaceHigh, borderWidth: 1.5, borderColor: t.borderHi }}>
              <Sans size={10} weight="700" color={t.text}>
                {item.status === 'cancelled' ? 'Cancelled' : outingRole}
              </Sans>
            </View>
          </View>
          <Syne style={{ color: t.text }} size={17} numberOfLines={2}>
            {item.title}
          </Syne>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Sans size={12} color={t.textSub} numberOfLines={1} style={{ flex: 1 }}>
              {item.place ? outingVenue(item.place).label : 'Location TBD'}
            </Sans>
            <Sans size={12} weight="700" color={t.textMute}>
              {item.going}{item.max ? ' / ' + item.max : ''} going
            </Sans>
          </View>
        </NeoCard>
      </View>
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
              borderRadius: 12,
              borderWidth: 2,
              borderColor: t.borderHi,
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
}

function StaticList({
  items,
  header,
  open,
  emptyLabel,
  focused,
  suspended,
  outingRole,
}: {
  items: ProfileItem[];
  header?: React.ReactElement;
  open: (item: ProfileItem) => void;
  emptyLabel: string;
  focused: boolean;
  suspended: boolean;
  outingRole?: string;
}) {
  const { t } = useTheme();
  const [playing, setPlaying] = useState<number | null>(null);
  const date = (stamp: string) =>
    new Date(stamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  return (
    <FlatList
      data={items}
      keyExtractor={item => item.kind + ':' + item.id}
      ListHeaderComponent={header}
      renderItem={({ item }) =>
        renderProfileRow({ item, t, date, open, focused, suspended, playing, setPlaying, outingRole })
      }
      ListFooterComponent={
        !items.length ? (
          <Sans color={t.textMute} style={{ padding: 20 }}>
            {emptyLabel}
          </Sans>
        ) : null
      }
    />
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
  query,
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
  query?: string;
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
  const done = useRef(false);
  const busy = useRef(false);
  const generation = useRef(0);
  const [verified, setVerified] = useState(false);
  const [pulling, setPulling] = useState(false);
  const load = useCallback(
    async (refresh = false) => {
      if (!focused || busy.current || (!refresh && done.current)) return;
      const epoch = generation.current;
      const after = refresh ? undefined : cursor.current;
      busy.current = true;
      setLoading(true);
      setFailed(false);
      try {
        const page = query !== undefined
          ? await profilePage(owner, section, after, query)
          : await profilePage(owner, section, after);
        if (epoch !== generation.current) return;
        const last = page[page.length - 1];
        done.current = page.length < 20 || last?.id === after?.id;
        cursor.current = last;
        setItems(previous => {
          const next = refresh ? [] : [...previous];
          const ids = new Set(next.map(item => item.id));
          for (const item of page) {
            if (ids.has(item.id)) continue;
            ids.add(item.id);
            next.push(item);
          }
          return next;
        });
        setVerified(true);
      } catch {
        if (epoch === generation.current) {
          if (refresh) {
            setItems([]);
            cursor.current = undefined;
            done.current = false;
          }
          setFailed(true);
          setVerified(true);
        }
      } finally {
        if (epoch === generation.current) {
          busy.current = false;
          setLoading(false);
          if (refresh) setPulling(false);
        }
      }
    },
    [owner, section, focused, query],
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
      data={privateUntilVerified && (!focused || !verified) ? [] : items}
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
      onEndReached={() => {
        if (!failed) void load();
      }}
      onEndReachedThreshold={0.3}
      viewabilityConfig={viewabilityConfig}
      onViewableItemsChanged={visibleChanged}
      contentContainerStyle={{ paddingBottom: 80 }}
      renderItem={({ item }) =>
        renderProfileRow({
          item,
          t,
          date,
          open,
          focused,
          suspended,
          playing,
          setPlaying,
          outingRole: section === 'Attended' ? 'Attended' : 'Hosted',
        })
      }
      ListFooterComponent={
        loading && !items.length ? (
          <View style={{ paddingHorizontal: 18, paddingTop: 12 }}>
            <LoadingPlaceholder
              variant={section === 'Posts' ? 'feed' : section === 'Outings' ? 'outing' : 'list'}
              label={'Loading ' + section.toLowerCase()}
            />
          </View>
        ) : loading ? (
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
              : section === 'Attended'
              ? 'No attended outings yet.'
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
  renderHeader,
  onPost,
  onOuting,
  onPerson,
  onMyOutings,
  visitorSummary,
  onSummaryRefresh,
  showExtendedTabs = false,
  attendedCount = 0,
  attendedFallback = [],
  savedItems = [],
  tabRequest,
  onTabChange,
  focused,
}: ProfileContentProps & { owner: string; focused: boolean }) {
  const { t } = useTheme();
  const [section, setSection] = useState<'Posts' | 'Hosted' | 'Attended' | 'Saved'>('Posts');
  const [connections, setConnections] = useState<'Followers' | 'Following' | null>(null);
  const [connectionQuery, setConnectionQuery] = useState('');
  const [localSummary, setSummary] = useState<ProfileSummary | null>(null);
  const [failed, setFailed] = useState(false),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    if (tabRequest) {
      setSection(tabRequest.tab);
      onTabChange?.(tabRequest.tab);
    }
  }, [onTabChange, tabRequest]);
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
  const tabs = useMemo(
    () =>
      showExtendedTabs
        ? (['Posts', 'Hosted', 'Attended', 'Saved'] as const)
        : (['Posts', 'Hosted'] as const),
    [showExtendedTabs],
  );
  const tabResponder = useMemo(() => {
    if (!PanResponder?.create) return { panHandlers: {} };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => {
        if (g.numberActiveTouches !== 1) return false;
        if (Math.abs(g.dx) <= 14 || Math.abs(g.dx) <= 1.5 * Math.abs(g.dy)) return false;
        const idx = tabs.indexOf(section as never);
        const nextIdx = idx + (g.dx < 0 ? 1 : -1);
        return nextIdx >= 0 && nextIdx < tabs.length;
      },
      onPanResponderRelease: (_, g) => {
        if ((Math.abs(g.dx) < 30 && Math.abs(g.vx) < 0.3) || Math.abs(g.dx) < 1.3 * Math.abs(g.dy)) return;
        const idx = tabs.indexOf(section as never);
        const nextTab = tabs[idx + (g.dx < 0 ? 1 : -1)];
        if (nextTab) {
          setSection(nextTab);
          onTabChange?.(nextTab);
        }
      },
    });
  }, [onTabChange, section, tabs]);
  const tabLabel = (tab: (typeof tabs)[number]) => {
    if (tab === 'Posts') return `Posts${summary ? ` (${summary.posts_count})` : ''}`;
    if (tab === 'Hosted') return `${showExtendedTabs ? 'Hosted' : 'Outings'}${summary ? (showExtendedTabs ? ` (${summary.hosted_count})` : `  ${summary.hosted_count}`) : ''}`;
    if (tab === 'Attended') return `Attended (${attendedCount})`;
    return `Saved${savedItems.length ? ` (${savedItems.length})` : ''}`;
  };
  const listHeader = (
    <View>
      {renderHeader ? renderHeader({ summary, openConnections: setConnections }) : (
        <>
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
              {(['Followers', 'Following'] as const).map(kind => (
                <Pressable
                  key={kind}
                  accessibilityRole="button"
                  onPress={() => { setConnectionQuery(''); setConnections(kind); }}
                  style={{ minHeight: 44, justifyContent: 'center' }}
                >
                  <Sans weight="700" color={t.text}>
                    {kind === 'Followers' ? summary.followers_count : summary.following_count}{' '}
                    {kind.toLowerCase()}
                  </Sans>
                </Pressable>
              ))}
              {Number.isFinite(Date.parse(summary.joined_at)) && (
                <Sans size={12} color={t.textMute}>
                  Joined {new Date(summary.joined_at).getFullYear()}
                </Sans>
              )}
            </View>
          )}
        </>
      )}
      {failed && <Action label="Retry profile stats" onPress={refresh} />}
      <View
        style={{
          flexDirection: 'row',
          paddingHorizontal: 18,
          borderBottomWidth: 2,
          borderColor: t.borderHi,
          gap: showExtendedTabs ? 16 : 20,
        }}
      >
        {tabs.map(tab => (
          <Pressable
            key={tab}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === section }}
            onPress={() => {
              setSection(tab);
              onTabChange?.(tab);
            }}
            style={{
              minHeight: 48,
              justifyContent: 'center',
              borderBottomWidth: 2,
              borderColor: section === tab ? t.accent : 'transparent',
            }}
          >
            <Sans size={showExtendedTabs ? 13 : 14} weight="700" color={section === tab ? t.text : t.textMute}>
              {tabLabel(tab)}
            </Sans>
          </Pressable>
        ))}
      </View>
      {section === 'Hosted' && onMyOutings && <Action label="Manage my outings" onPress={onMyOutings} />}
    </View>
  );
  return (
    <View style={{ flex: 1 }} {...tabResponder.panHandlers}>
      {section === 'Saved' ? (
        <StaticList
          key="Saved"
          items={savedItems}
          header={listHeader}
          open={open}
          emptyLabel="No saved posts yet."
          focused={focused}
          suspended={!!connections}
        />
      ) : section === 'Attended' && attendedFallback.length > 0 && attendedCount === attendedFallback.length ? (
        <StaticList
          key="AttendedFallback"
          items={attendedFallback}
          header={listHeader}
          open={open}
          emptyLabel="No attended outings yet."
          focused={focused}
          suspended={!!connections}
          outingRole="Attended"
        />
      ) : (
        <PagedList
          key={section}
          owner={owner}
          section={section === 'Hosted' ? 'Outings' : section}
          header={listHeader}
          open={open}
          revision={revision}
          onRefresh={refresh}
          suspended={!!connections}
          focused={focused}
          privateUntilVerified={owner !== viewer}
        />
      )}
      {connections && focused && (
        <Modal visible animationType="none" onRequestClose={() => { setConnections(null); setConnectionQuery(''); }}>
          <View style={{ flex: 1, backgroundColor: t.bg }}>
            <Header title={connections} back onBack={() => { setConnections(null); setConnectionQuery(''); }} showNotification={false} />
            <View style={{ paddingHorizontal: 18, paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: t.borderHi }}>
              <TextInput
                accessibilityLabel={`Search ${connections.toLowerCase()}`}
                value={connectionQuery}
                onChangeText={setConnectionQuery}
                placeholder={`Search ${connections.toLowerCase()}…`}
                placeholderTextColor={t.textMute}
                autoCapitalize="none"
                autoCorrect={false}
                style={{
                  minHeight: 44,
                  paddingHorizontal: 14,
                  borderRadius: 12,
                  borderWidth: 2,
                  borderColor: t.borderHi,
                  backgroundColor: t.surface,
                  color: t.text,
                  fontFamily: 'DMSans_500Medium',
                  fontSize: 14,
                }}
              />
            </View>
            <PagedList
              key={`${connections}:${connectionQuery.trim()}`}
              owner={owner}
              section={connections}
              query={connectionQuery}
              open={open}
            />
          </View>
        </Modal>
      )}
    </View>
  );
}
