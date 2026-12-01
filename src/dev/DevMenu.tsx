import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, Share, TextInput, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext.tsx';
import { Sans, Syne } from '../components/Wordmark.tsx';
import { NeoBtn } from '../components/NeoBtn.tsx';
import { useAppStore } from '../store/appStore.ts';
import { navigationRef, devControls } from '../app/navigationRef.ts';
import { DevLogger, LogEntry, LogLevel } from './DevLogger.ts';

type DevTab = 'logs' | 'network' | 'tools';
type LogFilter = 'all' | 'error' | 'warn' | 'info' | 'nav' | 'network';

const TABS: Array<{ key: DevTab; label: string }> = [
  { key: 'logs', label: 'Logs' },
  { key: 'network', label: 'Net' },
  { key: 'tools', label: 'Tools' },
];

const LOG_FILTERS: LogFilter[] = ['all', 'error', 'warn', 'info', 'nav', 'network'];

const toneForLevel = (
  level: LogLevel,
  tokens: { textSub: string; textMute: string; danger: string; success: string; accent: string },
) => {
  if (level === 'error') return tokens.danger;
  if (level === 'warn') return tokens.accent;
  if (level === 'network') return tokens.success;
  if (level === 'nav') return tokens.textMute;
  return tokens.textSub;
};

export function DevMenu({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t, toggle } = useTheme();
  const [tab, setTab] = useState<DevTab>('logs');
  const [query, setQuery] = useState('');
  const [logFilter, setLogFilter] = useState<LogFilter>('all');
  const [captureLevel, setCaptureLevel] = useState<LogLevel>(DevLogger.getMinLevel());
  const [networkOnlyErrors, setNetworkOnlyErrors] = useState(false);
  const [expandedLogId, setExpandedLogId] = useState<number | null>(null);
  const [, setVersion] = useState(0);
  const rafRef = useRef<number | null>(null);
  const initialStateRef = useRef(useAppStore.getState());
  const storeState = useAppStore();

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
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const logs = DevLogger.getEntries();
  const networkLogs = DevLogger.getNetworkEntries();
  const counts = DevLogger.getCounts();
  const paused = DevLogger.isPaused();
  const unreadNotifications = storeState.notifications.filter((item) => !item.read).length;

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs
      .filter((entry) => (logFilter === 'all' ? true : entry.level === logFilter))
      .filter((entry) => (q ? entry.message.toLowerCase().includes(q) : true))
      .slice(0, 160);
  }, [logFilter, logs, query]);

  const filteredNet = useMemo(() => {
    const q = query.trim().toLowerCase();
    return networkLogs
      .filter((entry) => (networkOnlyErrors ? !entry.ok : true))
      .filter((entry) => {
        if (!q) return true;
        return (
          entry.url.toLowerCase().includes(q) ||
          entry.method.toLowerCase().includes(q) ||
          String(entry.status ?? '').includes(q)
        );
      })
      .slice(0, 160);
  }, [networkLogs, networkOnlyErrors, query]);

  const navMain = (screen: 'OutingsTab' | 'FeedTab' | 'SearchTab' | 'ChatTab' | 'MeTab') => {
    if (!navigationRef.isReady()) return;
    (navigationRef as any).navigate('Main', { screen });
    onClose();
  };

  const navNotifications = () => {
    if (!navigationRef.isReady()) return;
    (navigationRef as any).navigate('Notifications');
    onClose();
  };

  const updateCaptureLevel = (level: LogLevel) => {
    DevLogger.setMinLevel(level);
    setCaptureLevel(level);
  };

  const shareDiagnostics = async (mode: 'all' | 'upload') => {
    const snapshot = DevLogger.getSnapshot();
    const payload = mode === 'all'
      ? snapshot
      : {
        ...snapshot,
        logs: snapshot.logs.filter((entry) =>
          entry.message.toLowerCase().includes('upload')
          || entry.message.toLowerCase().includes('generate-upload-url')
          || entry.message.toLowerCase().includes('avatar')
          || entry.message.toLowerCase().includes('media'),
        ),
        network: snapshot.network.filter((entry) => {
          const u = entry.url.toLowerCase();
          return u.includes('generate-upload-url') || u.includes('cdn.outing.app') || u.includes('/functions/v1/');
        }),
      };

    try {
      await Share.share({
        title: mode === 'all' ? 'Outing Debug Snapshot' : 'Outing Upload Diagnostics',
        message: JSON.stringify(payload, null, 2),
      });
    } catch (error: any) {
      console.warn('shareDiagnostics failed:', error?.message || error);
    }
  };

  const renderLogRow = (entry: LogEntry) => {
    const tone = toneForLevel(entry.level, t);
    const expanded = expandedLogId === entry.seq;
    return (
      <Pressable
        key={`${entry.seq}-${entry.timestamp}`}
        onPress={() => setExpandedLogId((prev) => (prev === entry.seq ? null : entry.seq))}
        style={{
          borderWidth: 1,
          borderColor: t.border,
          backgroundColor: t.surface,
          borderLeftWidth: 3,
          borderLeftColor: tone,
          padding: 8,
          gap: 2,
        }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Sans size={10} weight="700" color={tone}>{entry.level.toUpperCase()}</Sans>
          <Sans size={10} color={t.textDim}>#{entry.seq}</Sans>
        </View>
        <Sans size={11} color={t.textSub} numberOfLines={expanded ? undefined : 3}>{entry.message}</Sans>
        {expanded && entry.stack ? <Sans size={10} color={t.textDim}>{entry.stack}</Sans> : null}
      </Pressable>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'flex-end' }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        <View style={{ maxHeight: '76%', backgroundColor: t.bg, borderTopWidth: 2, borderTopColor: t.border }}>
          <View style={{ paddingHorizontal: 10, paddingTop: 10, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: t.border, gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Syne size={14} style={{ color: t.text }}>Dev Console {paused ? '⏸' : '🟢'}</Syne>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable onPress={() => DevLogger.togglePaused()} style={{ borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, paddingHorizontal: 8, paddingVertical: 4 }}>
                  <Sans size={10} weight="700">{paused ? 'Resume' : 'Pause'}</Sans>
                </Pressable>
                <Pressable onPress={onClose}>
                  <Sans size={11} weight="700" color={t.textDim}>Close</Sans>
                </Pressable>
              </View>
            </View>
            <Sans size={10} color={t.textDim}>
              E:{counts.error} · W:{counts.warn} · Net:{networkLogs.length} · Unread:{unreadNotifications}
            </Sans>
            {(tab === 'logs' || tab === 'network') ? (
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={tab === 'logs' ? 'Search logs...' : 'Search network...'}
                placeholderTextColor={t.textDim}
                style={{
                  borderWidth: 1,
                  borderColor: t.border,
                  backgroundColor: t.surface,
                  color: t.text,
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  fontFamily: 'DMSans_1',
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
                    paddingVertical: 9,
                    backgroundColor: active ? t.text : t.surface,
                    borderRightWidth: key === 'tools' ? 0 : 1,
                    borderRightColor: t.border,
                  }}
                >
                  <Sans size={11} weight="700" color={active ? t.bg : t.text}>{label}</Sans>
                </Pressable>
              );
            })}
          </View>

          <View style={{ padding: 10, minHeight: 320 }}>
            {tab === 'logs' ? (
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingBottom: 20 }}>
                <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                  {LOG_FILTERS.map((f) => {
                    const active = logFilter === f;
                    return (
                      <Pressable
                        key={f}
                        onPress={() => setLogFilter(f)}
                        style={{
                          borderWidth: 1,
                          borderColor: active ? t.text : t.border,
                          backgroundColor: active ? t.text : t.surface,
                          paddingHorizontal: 8,
                          paddingVertical: 5,
                        }}
                      >
                        <Sans size={10} weight="700" color={active ? t.bg : t.textSub}>{f.toUpperCase()}</Sans>
                      </Pressable>
                    );
                  })}
                </View>
                {filteredLogs.length === 0 ? <Sans size={11} color={t.textDim}>No matching logs.</Sans> : null}
                {filteredLogs.map(renderLogRow)}
              </ScrollView>
            ) : null}

            {tab === 'network' ? (
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingBottom: 20 }}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Pressable
                    onPress={() => setNetworkOnlyErrors((v) => !v)}
                    style={{
                      borderWidth: 1,
                      borderColor: t.border,
                      backgroundColor: networkOnlyErrors ? `${t.danger}25` : t.surface,
                      paddingHorizontal: 8,
                      paddingVertical: 5,
                    }}
                  >
                    <Sans size={10} weight="700" color={networkOnlyErrors ? t.danger : t.textSub}>
                      {networkOnlyErrors ? 'Failing only' : 'All requests'}
                    </Sans>
                  </Pressable>
                  <Pressable onPress={() => DevLogger.clearNetworkOnly()} style={{ borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, paddingHorizontal: 8, paddingVertical: 5 }}>
                    <Sans size={10} weight="700">Clear</Sans>
                  </Pressable>
                </View>
                {filteredNet.length === 0 ? <Sans size={11} color={t.textDim}>No matching network calls.</Sans> : null}
                {filteredNet.map((entry) => (
                  <View
                    key={`${entry.seq}-${entry.timestamp}`}
                    style={{
                      borderWidth: 1,
                      borderColor: t.border,
                      backgroundColor: t.surface,
                      borderLeftWidth: 3,
                      borderLeftColor: entry.ok ? t.success : t.danger,
                      padding: 8,
                      gap: 2,
                    }}
                  >
                    <Sans size={11} weight="700" color={entry.ok ? t.success : t.danger}>
                      {entry.method} · {entry.status ?? 'ERR'} · {entry.duration}ms
                    </Sans>
                    <Sans size={10} color={t.textSub}>{entry.url}</Sans>
                    {entry.error ? <Sans size={10} color={t.danger}>{entry.error}</Sans> : null}
                  </View>
                ))}
              </ScrollView>
            ) : null}

            {tab === 'tools' ? (
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingBottom: 20 }}>
                <Sans size={11} color={t.textDim}>Capture level</Sans>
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
                          paddingHorizontal: 8,
                          paddingVertical: 6,
                        }}
                      >
                        <Sans size={10} weight="700" color={active ? t.bg : t.textSub}>{level.toUpperCase()}</Sans>
                      </Pressable>
                    );
                  })}
                </View>

                <NeoBtn full small onPress={() => DevLogger.clearLogsOnly()}>Clear Logs</NeoBtn>
                <NeoBtn full small onPress={() => DevLogger.clearNetworkOnly()}>Clear Network</NeoBtn>
                <NeoBtn full small onPress={() => { void shareDiagnostics('upload'); }}>Share Upload Diagnostics</NeoBtn>
                <NeoBtn full small onPress={() => { void shareDiagnostics('all'); }}>Share Full Debug Snapshot</NeoBtn>
                <NeoBtn full small onPress={toggle}>Toggle Theme</NeoBtn>
                <NeoBtn full small invert onPress={() => devControls.setReady(true)}>Force App Ready</NeoBtn>
                <NeoBtn full small invert onPress={() => devControls.setReady(false)}>Force Onboarding</NeoBtn>
                <NeoBtn full small onPress={() => useAppStore.getState().markAllNotificationsRead()}>Mark Notifications Read</NeoBtn>
                <NeoBtn full small danger onPress={() => (useAppStore as any).setState(initialStateRef.current, true)}>Reset App State</NeoBtn>

                <Sans size={11} color={t.textDim} style={{ marginTop: 4 }}>Quick navigation</Sans>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <NeoBtn small onPress={() => navMain('OutingsTab')}>Outings</NeoBtn>
                  <NeoBtn small onPress={() => navMain('FeedTab')}>Feed</NeoBtn>
                  <NeoBtn small onPress={() => navMain('SearchTab')}>Search</NeoBtn>
                  <NeoBtn small onPress={() => navMain('ChatTab')}>Chat</NeoBtn>
                  <NeoBtn small onPress={() => navMain('MeTab')}>Me</NeoBtn>
                  <NeoBtn small onPress={navNotifications}>Notifications</NeoBtn>
                </View>
              </ScrollView>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}
