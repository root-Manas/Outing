import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, Share, TextInput, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { Sans, Syne } from '../Wordmark';
import { NeoBtn } from '../NeoBtn';
import { useAppStore } from '../../store/appStore';
import { navigationRef, devControls } from '../../navigation/navigationRef';
import { DevLogger, LogLevel } from './DevLogger';

type DevTab = 'logs' | 'network' | 'state' | 'actions';
type LogFilter = 'all' | LogLevel;

const TABS: { key: DevTab; label: string }[] = [
  { key: 'logs', label: '📜 Logs' },
  { key: 'network', label: '🌐 Net' },
  { key: 'state', label: '🧠 State' },
  { key: 'actions', label: '🛠 Actions' },
];

const LOG_FILTERS: { key: LogFilter; label: string }[] = [
  { key: 'all', label: 'ALL' },
  { key: 'error', label: '❌' },
  { key: 'warn', label: '⚠️' },
  { key: 'info', label: 'ℹ️' },
  { key: 'network', label: '🌐' },
  { key: 'nav', label: '🧭' },
  { key: 'lifecycle', label: '🫀' },
  { key: 'debug', label: '🐞' },
  { key: 'log', label: '🗒️' },
];

function toneForLevel(level: LogLevel, fallback: string, danger: string, accent: string, success: string) {
  if (level === 'error') return danger;
  if (level === 'warn') return '#f59e0b';
  if (level === 'info') return accent;
  if (level === 'debug') return '#8b5cf6';
  if (level === 'network') return success;
  if (level === 'nav') return '#06b6d4';
  if (level === 'lifecycle') return '#d97706';
  return fallback;
}

function formatStateValue(val: unknown) {
  if (Array.isArray(val)) return `Array(${val.length})`;
  if (val && typeof val === 'object') return `Object(${Object.keys(val as Record<string, unknown>).length})`;
  return String(val);
}

function safeJson(value: unknown) {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function DevMenu({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t, toggle } = useTheme();
  const [tab, setTab] = useState<DevTab>('logs');
  const [query, setQuery] = useState('');
  const [stateQuery, setStateQuery] = useState('');
  const [logFilter, setLogFilter] = useState<LogFilter>('all');
  const [captureLevel, setCaptureLevel] = useState<LogLevel>(DevLogger.getMinLevel());
  const [networkOnlyErrors, setNetworkOnlyErrors] = useState(false);
  const [selectedStateKey, setSelectedStateKey] = useState<string | null>(null);
  const [, setVersion] = useState(0);
  const rafRef = useRef<number | null>(null);
  const initialStateRef = useRef(useAppStore.getState());
  const storeState = useAppStore();
  const storeRecord = storeState as unknown as Record<string, unknown>;

  useEffect(() => {
    const unsub = DevLogger.subscribe(() => {
      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        setVersion((v) => v + 1);
      });
    });
    return () => {
      unsub();
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const logs = DevLogger.getEntries();
  const networkLogs = DevLogger.getNetworkEntries();
  const paused = DevLogger.isPaused();
  const counts = DevLogger.getCounts();

  const stateKeys = useMemo(
    () =>
      Object.keys(storeState)
        .filter((key) => typeof storeRecord[key] !== 'function')
        .filter((key) => key.toLowerCase().includes(stateQuery.trim().toLowerCase())),
    [storeState, storeRecord, stateQuery],
  );

  const selectedStateValue = selectedStateKey ? storeRecord[selectedStateKey] : undefined;
  const stateValuePreview = useMemo(() => safeJson(selectedStateValue), [selectedStateValue]);

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((entry) => {
      const levelMatch = logFilter === 'all' ? true : entry.level === logFilter;
      const queryMatch = q ? entry.message.toLowerCase().includes(q) || entry.level.toLowerCase().includes(q) : true;
      return levelMatch && queryMatch;
    });
  }, [logs, query, logFilter]);

  const filteredNetwork = useMemo(() => {
    const q = query.trim().toLowerCase();
    return networkLogs.filter((entry) => {
      const failMatch = networkOnlyErrors ? !entry.ok : true;
      const queryMatch = q
        ? entry.url.toLowerCase().includes(q) || entry.method.toLowerCase().includes(q) || String(entry.status ?? '').includes(q)
        : true;
      return failMatch && queryMatch;
    });
  }, [networkLogs, query, networkOnlyErrors]);

  const visibleLogs = useMemo(() => filteredLogs.slice(0, 250), [filteredLogs]);
  const visibleNetwork = useMemo(() => filteredNetwork.slice(0, 250), [filteredNetwork]);

  const summary = useMemo(() => {
    const unread = storeState.notifications.filter((item) => !item.read).length;
    return [
      `session=${DevLogger.getSessionId() || 'n/a'}`,
      `logs=${logs.length}`,
      `errors=${counts.error}`,
      `net=${networkLogs.length}`,
      `unread=${unread}`,
      `outings=${storeState.outings.length}`,
      `groups=${storeState.groups.length}`,
    ].join(' · ');
  }, [
    counts.error,
    logs.length,
    networkLogs.length,
    storeState.groups.length,
    storeState.notifications,
    storeState.outings.length,
  ]);

  const navMain = (screen: 'OutingsTab' | 'FeedTab' | 'SearchTab' | 'ChatTab' | 'MeTab') => {
    if (!navigationRef.isReady()) return;
    (navigationRef as any).navigate('Main', { screen });
    onClose();
  };

  const navScreen = (screen: string, params?: Record<string, unknown>) => {
    if (!navigationRef.isReady()) return;
    (navigationRef as any).navigate(screen, params);
    onClose();
  };

  const exportSnapshot = async () => {
    try {
      await Share.share({
        title: 'Outing Dev Snapshot',
        message: DevLogger.getSnapshotText(),
      });
    } catch {}
  };

  const updateCaptureLevel = (level: LogLevel) => {
    DevLogger.setMinLevel(level);
    setCaptureLevel(level);
  };

  const renderLogs = () => (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingBottom: 24 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {LOG_FILTERS.map((opt) => {
          const active = logFilter === opt.key;
          return (
            <Pressable
              key={opt.key}
              onPress={() => setLogFilter(opt.key)}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderWidth: 1,
                borderColor: active ? t.text : t.border,
                backgroundColor: active ? t.text : t.surface,
              }}
            >
              <Sans size={10} weight="700" color={active ? t.bg : t.textSub}>
                {opt.label}
              </Sans>
            </Pressable>
          );
        })}
      </View>

      {filteredLogs.length === 0 ? <Sans size={12} color={t.textDim}>No logs match filters.</Sans> : null}
      {filteredLogs.length > visibleLogs.length ? (
        <Sans size={11} color={t.textDim}>Showing latest {visibleLogs.length} of {filteredLogs.length} logs.</Sans>
      ) : null}
      {visibleLogs.map((entry) => {
        const tone = toneForLevel(entry.level, t.textSub, t.danger, t.accent, t.success);
        return (
          <View
            key={`${entry.seq}-${entry.timestamp}`}
            style={{
              borderWidth: 1,
              borderColor: t.border,
              backgroundColor: t.surface,
              borderLeftWidth: 4,
              borderLeftColor: tone,
              padding: 10,
              gap: 3,
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Sans size={10} weight="700" color={tone}>
                {entry.level.toUpperCase()}
              </Sans>
              <Sans size={10} color={t.textDim}>
                #{entry.seq} · {new Date(entry.timestamp).toLocaleTimeString()}
              </Sans>
            </View>
            <Sans size={11} color={t.textSub}>
              {entry.message}
            </Sans>
            {entry.stack ? (
              <Sans size={10} color={t.textDim}>
                {entry.stack}
              </Sans>
            ) : null}
          </View>
        );
      })}
    </ScrollView>
  );

  const renderNetwork = () => (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingBottom: 24 }}>
      <Pressable
        onPress={() => setNetworkOnlyErrors((v) => !v)}
        style={{
          alignSelf: 'flex-start',
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderWidth: 1,
          borderColor: networkOnlyErrors ? t.danger : t.border,
          backgroundColor: networkOnlyErrors ? `${t.danger}20` : t.surface,
        }}
      >
        <Sans size={10} weight="700" color={networkOnlyErrors ? t.danger : t.textSub}>
          {networkOnlyErrors ? '❌ Failing only' : '✅ Showing all requests'}
        </Sans>
      </Pressable>

      {filteredNetwork.length === 0 ? <Sans size={12} color={t.textDim}>No network entries match filters.</Sans> : null}
      {filteredNetwork.length > visibleNetwork.length ? (
        <Sans size={11} color={t.textDim}>Showing latest {visibleNetwork.length} of {filteredNetwork.length} requests.</Sans>
      ) : null}
      {visibleNetwork.map((entry) => {
        const tone = entry.ok ? t.success : t.danger;
        return (
          <View
            key={`${entry.seq}-${entry.timestamp}`}
            style={{
              borderWidth: 1,
              borderColor: t.border,
              backgroundColor: t.surface,
              borderLeftWidth: 4,
              borderLeftColor: tone,
              padding: 10,
              gap: 3,
            }}
          >
            <Sans size={11} weight="700" color={tone}>
              {entry.method} · {entry.status ?? 'ERR'} · {entry.duration}ms
            </Sans>
            <Sans size={10} color={t.textSub}>
              {entry.url}
            </Sans>
            {entry.error ? <Sans size={10} color={t.danger}>⚠ {entry.error}</Sans> : null}
          </View>
        );
      })}
    </ScrollView>
  );

  const renderState = () => (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingBottom: 24 }}>
      <Sans size={11} color={t.textDim}>Tap a state key to inspect live JSON value.</Sans>
      {stateKeys.map((key) => {
        const val = storeRecord[key];
        const selected = selectedStateKey === key;
        return (
          <Pressable
            key={key}
            onPress={() => setSelectedStateKey(key)}
            style={{
              borderWidth: 1,
              borderColor: selected ? t.accent : t.border,
              backgroundColor: selected ? `${t.accent}20` : t.surface,
              padding: 10,
              gap: 2,
            }}
          >
            <Sans size={11} weight="700" color={selected ? t.accent : t.text}>
              {selected ? '👉 ' : ''}{key}
            </Sans>
            <Sans size={11} color={t.textSub}>
              {formatStateValue(val)}
            </Sans>
          </Pressable>
        );
      })}

      {selectedStateKey ? (
        <View style={{ borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, padding: 10, gap: 4 }}>
          <Sans size={11} weight="700" color={t.text}>🧾 {selectedStateKey}</Sans>
          <Sans size={10} color={t.textSub}>{stateValuePreview}</Sans>
        </View>
      ) : null}
    </ScrollView>
  );

  const renderActions = () => (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingBottom: 24 }}>
      <Sans size={11} color={t.textDim}>Logger Controls</Sans>
      <NeoBtn full small invert onPress={() => DevLogger.togglePaused()}>
        {paused ? '▶️ Resume Logger' : '⏸ Pause Logger'}
      </NeoBtn>
      <Sans size={11} color={t.textDim}>Capture Level</Sans>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(['debug', 'log', 'info', 'warn', 'error'] as LogLevel[]).map((level) => {
          const active = captureLevel === level;
          return (
            <Pressable
              key={level}
              onPress={() => updateCaptureLevel(level)}
              style={{
                borderWidth: 1,
                borderColor: active ? t.text : t.border,
                backgroundColor: active ? t.text : t.surface,
                paddingHorizontal: 10,
                paddingVertical: 6,
              }}
            >
              <Sans size={10} weight="700" color={active ? t.bg : t.textSub}>{level.toUpperCase()}</Sans>
            </Pressable>
          );
        })}
      </View>
      <NeoBtn full small onPress={() => DevLogger.clearLogsOnly()}>🧹 Clear Log Entries</NeoBtn>
      <NeoBtn full small onPress={() => DevLogger.clearNetworkOnly()}>🧹 Clear Network Entries</NeoBtn>
      <NeoBtn full small onPress={exportSnapshot}>📤 Share Snapshot JSON</NeoBtn>

      <Sans size={11} color={t.textDim} style={{ marginTop: 8 }}>App Controls</Sans>
      <NeoBtn full small onPress={toggle}>🌓 Toggle Theme</NeoBtn>
      <NeoBtn full small invert onPress={() => devControls.setReady(true)}>✅ Force App Ready</NeoBtn>
      <NeoBtn full small invert onPress={() => devControls.setReady(false)}>🧪 Force Onboarding</NeoBtn>
      <NeoBtn full small onPress={() => useAppStore.getState().markAllNotificationsRead()}>🔔 Mark All Notifications Read</NeoBtn>
      <NeoBtn
        full
        small
        danger
        onPress={() => {
          (useAppStore as any).setState(initialStateRef.current, true);
        }}
      >
        ♻️ Reset App State To Initial
      </NeoBtn>

      <Sans size={11} color={t.textDim} style={{ marginTop: 8 }}>Quick Navigate</Sans>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <NeoBtn small onPress={() => navMain('OutingsTab')}>🏃 Outings</NeoBtn>
        <NeoBtn small onPress={() => navMain('FeedTab')}>📰 Feed</NeoBtn>
        <NeoBtn small onPress={() => navMain('SearchTab')}>🔎 Search</NeoBtn>
        <NeoBtn small onPress={() => navMain('ChatTab')}>💬 Chat</NeoBtn>
        <NeoBtn small onPress={() => navMain('MeTab')}>🙋 Me</NeoBtn>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <NeoBtn small onPress={() => navScreen('Notifications')}>🔔 Notifications</NeoBtn>
        <NeoBtn small onPress={() => navScreen('SearchOverlay')}>🛰 Search Overlay</NeoBtn>
        <NeoBtn small onPress={() => navScreen('CreateOuting')}>➕ Create Outing</NeoBtn>
        <NeoBtn small onPress={() => navScreen('CreateChatGroup')}>👥 Create Chat Group</NeoBtn>
        <NeoBtn small onPress={() => navScreen('OutingDetails', { outingId: 1 })}>📍 Outing 1</NeoBtn>
        <NeoBtn small onPress={() => navScreen('GroupDetails', { groupId: 1 })}>👥 Group 1</NeoBtn>
        <NeoBtn small onPress={() => navScreen('UserDetails', { userId: 2 })}>🙍 User 2</NeoBtn>
      </View>
    </ScrollView>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'flex-end' }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        <View style={{ maxHeight: '90%', backgroundColor: t.bg, borderTopWidth: 2, borderTopColor: t.border }}>
          <View style={{ paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: t.border, gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Syne size={16} style={{ color: t.text }}>
                ⚙️ Dev Console {paused ? '⏸' : '🟢'}
              </Syne>
              <Pressable onPress={onClose}>
                <Sans size={12} weight="700" color={t.textDim}>Close</Sans>
              </Pressable>
            </View>

            <Sans size={10} color={t.textDim}>{summary}</Sans>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <View style={{ borderWidth: 1, borderColor: t.border, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: t.surface }}>
                <Sans size={10} color={t.textSub}>❌ {counts.error}</Sans>
              </View>
              <View style={{ borderWidth: 1, borderColor: t.border, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: t.surface }}>
                <Sans size={10} color={t.textSub}>⚠️ {counts.warn}</Sans>
              </View>
              <View style={{ borderWidth: 1, borderColor: t.border, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: t.surface }}>
                <Sans size={10} color={t.textSub}>🌐 {networkLogs.length}</Sans>
              </View>
            </View>

            {(tab === 'logs' || tab === 'network' || tab === 'state') ? (
              <TextInput
                value={tab === 'state' ? stateQuery : query}
                onChangeText={tab === 'state' ? setStateQuery : setQuery}
                placeholder={tab === 'state' ? 'Filter state keys...' : 'Search logs / URLs...'}
                placeholderTextColor={t.textDim}
                style={{
                  borderWidth: 1,
                  borderColor: t.border,
                  backgroundColor: t.surface,
                  color: t.text,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  fontFamily: 'DMSans_500Medium',
                  fontSize: 12,
                }}
              />
            ) : null}
          </View>

          <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: t.border }}>
            {TABS.map(({ key, label }) => {
              const active = tab === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => setTab(key)}
                  style={{
                    flex: 1,
                    alignItems: 'center',
                    paddingVertical: 10,
                    backgroundColor: active ? t.text : t.surface,
                    borderRightWidth: key !== 'actions' ? 1 : 0,
                    borderRightColor: t.border,
                  }}
                >
                  <Sans size={11} weight="700" color={active ? t.bg : t.text}>
                    {label}
                  </Sans>
                </Pressable>
              );
            })}
          </View>

          <View style={{ padding: 12, minHeight: 360 }}>
            {tab === 'logs' ? renderLogs() : null}
            {tab === 'network' ? renderNetwork() : null}
            {tab === 'state' ? renderState() : null}
            {tab === 'actions' ? renderActions() : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}
