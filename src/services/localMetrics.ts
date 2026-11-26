import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

type Metric = 'composePost' | 'sendMessage' | 'openChat' | 'deleteMessage';
type Summary = Partial<Record<Metric, { count: number; meanMs: number }>>;
type Settings = { enabled: boolean; summary: Summary };
const disabled: Settings = { enabled: false, summary: {} };
const key = (uid: string) => `outing:local-timings:v1:${uid}`;
let pending = Promise.resolve();

function enqueue(action: () => Promise<void>) {
  pending = pending.then(action).catch(() => {});
  return pending;
}

async function read(uid: string): Promise<Settings> {
  const raw = await AsyncStorage.getItem(key(uid));
  const parsed = raw ? JSON.parse(raw) : null;
  return parsed?.enabled === true ? { enabled: true, summary: parsed.summary ?? {} } : disabled;
}

export function recordLocalTiming(uid: string | null | undefined, metric: Metric, elapsedMs: number) {
  if (!uid || !Number.isFinite(elapsedMs) || elapsedMs < 0 || elapsedMs > 3600000) return;
  void enqueue(async () => {
    const settings = await read(uid);
    if (!settings.enabled) return;
    const old = settings.summary[metric] ?? { count: 0, meanMs: 0 };
    const count = old.count + 1;
    settings.summary[metric] = { count, meanMs: old.meanMs + (elapsedMs - old.meanMs) / count };
    await AsyncStorage.setItem(key(uid), JSON.stringify(settings));
  });
}

export function useLocalMetrics(uid?: string | null) {
  const [snapshot, setSnapshot] = useState<{ uid: string; settings: Settings }>();
  useEffect(() => {
    let active = true;
    if (uid) void enqueue(async () => {
      const settings = await read(uid);
      if (active) setSnapshot({ uid, settings });
    });
    return () => { active = false; };
  }, [uid]);
  const setEnabled = useCallback((enabled: boolean) => {
    if (!uid) return;
    void enqueue(async () => {
      const settings = enabled ? { ...(await read(uid)), enabled } : disabled;
      if (enabled) await AsyncStorage.setItem(key(uid), JSON.stringify(settings));
      else await AsyncStorage.removeItem(key(uid));
      setSnapshot({ uid, settings });
    });
  }, [uid]);
  return { ...(snapshot?.uid === uid && snapshot ? snapshot.settings : disabled), setEnabled };
}
