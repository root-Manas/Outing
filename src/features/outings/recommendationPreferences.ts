import { useCallback, useSyncExternalStore } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useAppStore } from '../../store/appStore.ts';
import { supabase } from '../../lib/supabaseClient.ts';

interface Preferences {
  enabled: boolean;
  weights: Readonly<Record<string, number>>;
}
const disabled: Preferences = { enabled: false, weights: {} };
let cached = { owner: '', value: disabled, timestamp: 0 };
let revision = 0;
const listeners = new Set<() => void>();

function publish(owner: string, value: Preferences) {
  cached = { owner, value, timestamp: Date.now() };
  listeners.forEach(fn => fn());
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
export async function readRecommendationPreferences(owner: string): Promise<Preferences> {
  const version = revision;
  const { data, error } = await supabase.rpc('get_my_recommendations_v1');
  if (error || !data || typeof data.enabled !== 'boolean') throw new Error('Could not load recommendations.');
  if (useAppStore.getState().session?.user?.id !== owner) throw new Error('Account changed.');
  const value: Preferences = data.enabled ? { enabled: true, weights: data.weights ?? {} } : disabled;
  if (revision === version) publish(owner, value);
  return cached.owner === owner ? cached.value : disabled;
}
export async function setRecommendationPreferences(owner: string, enabled: boolean) {
  if (useAppStore.getState().session?.user?.id !== owner) throw new Error('Account changed.');
  const { error } = await supabase.rpc('set_my_recommendations_v1', { p_owner: owner, p_enabled: enabled });
  if (error) throw error;
  if (useAppStore.getState().session?.user?.id === owner) {
    revision++;
    publish(owner, enabled ? { enabled: true, weights: {} } : disabled);
  }
}
export function useRecommendationPreferences(owner?: string | null): Preferences {
  const value = useSyncExternalStore(subscribe, () => cached.owner === owner ? cached.value : disabled);
  useFocusEffect(useCallback(() => {
    if (owner && (cached.owner !== owner || Date.now() - cached.timestamp > 30_000)) {
      void readRecommendationPreferences(owner).catch(() => {});
    }
  }, [owner]));
  return value;
}
export function optedInRecommendationOwner(): string | undefined {
  const owner = useAppStore.getState().session?.user?.id;
  return owner === cached.owner && cached.value.enabled ? owner : undefined;
}
export async function recordRecommendationShare(owner: string, kind: 'post' | 'outing', id: number, platform: 'ios' | 'android' | 'other') {
  if (optedInRecommendationOwner() !== owner) return;
  await supabase.rpc('record_recommendation_share_v1', { p_owner: owner, p_kind: kind, p_id: id, p_platform: platform,
    p_outcome: platform === 'ios' ? 'completed' : 'sheet_opened' });
}
