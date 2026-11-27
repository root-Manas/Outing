import { useEffect, useMemo, useState } from 'react';
import { ACTIVITIES, type Activity } from '../data/catalog';
import { useAppStore } from '../store/appStore';
import { supabase } from './supabaseClient';

function requireOwner(owner?: string | null) {
  if (!owner || useAppStore.getState().session?.user?.id !== owner) {
    throw new Error('Sign in to save this activity.');
  }
}

export async function createCustomActivity(owner: string | null | undefined, label: string, emoji: string): Promise<Activity> {
  requireOwner(owner);
  const builtIn = ACTIVITIES.find(item => item.label.toLowerCase() === label.trim().toLowerCase());
  if (builtIn) return builtIn;
  const { data, error } = await supabase.rpc('create_custom_activity_v1', { p_owner: owner, p_label: label.trim(), p_emoji: emoji }).single<Activity>();
  if (error || !data) throw new Error(error?.message || 'Could not save this activity.');
  requireOwner(owner);
  useAppStore.getState().addCustomActivity(data);
  return data;
}

export async function resolveActivityIds(owner: string | null | undefined, ids: string[]): Promise<string[]> {
  const resolved: string[] = [];
  for (const id of new Set(ids)) {
    if (id.startsWith('custom-')) {
      const cached = useAppStore.getState().customActivities.find(item => item.id === id);
      const legacyLabel = /^custom-(.+)-\d+$/.exec(id)?.[1].replace(/-/g, ' ');
      const label = cached?.label || legacyLabel;
      if (!label) throw new Error('Choose the custom activity again to save it.');
      const activity = await createCustomActivity(owner, label, cached?.emoji || '✨');
      resolved.push(activity.id);
    } else {
      resolved.push(id);
    }
  }
  return Array.from(new Set(resolved));
}

export function useActivityCatalog(references: string[] = []) {
  useLoadCustomActivities(references.length > 0, references, false);
  const custom = useAppStore(state => state.customActivities);
  return useMemo(() => [...ACTIVITIES, ...(custom || [])], [custom]);
}

// Restore the user's own activities on another device, plus any shared labels
// already selected in their profile. Local legacy labels remain usable offline.
export function useLoadCustomActivities(enabled: boolean, selected: string[], includeOwn = true) {
  const owner = useAppStore(state => state.session?.user?.id);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const shared = JSON.stringify(Array.from(new Set(selected.filter(id => id?.startsWith('custom:') && (!includeOwn || !id.startsWith(`custom:${owner}:`))))).sort());
  useEffect(() => {
    if (!enabled || !owner || (!includeOwn && shared === '[]')) return;
    let active = true;
    setError(false);
    async function load() {
      const sharedIds: string[] = JSON.parse(shared);
      const saveRows = (rows: Activity[] | null) => {
        if (!active || useAppStore.getState().session?.user?.id !== owner) return;
        for (const row of rows || []) useAppStore.getState().addCustomActivity(row);
      };
      const cached = new Set(useAppStore.getState().customActivities.map(item => item.id));
      const missing = sharedIds.filter(id => !cached.has(id));
      for (let offset = 0; active && offset < missing.length; offset += 40) {
        const { data, error } = await supabase.from('activities').select('id,label,emoji,category').in('id', missing.slice(offset, offset + 40));
        if (error) throw error;
        saveRows(data);
      }
      if (!includeOwn) return;
      const size = 100;
      for (let offset = 0; active; offset += size) {
        const { data, error } = await supabase.from('activities').select('id,label,emoji,category')
          .like('id', `custom:${owner}:%`).order('id').range(offset, offset + size - 1);
        if (error) throw error;
        saveRows(data);
        if (!data || data.length < size) return;
      }
    }
    void load().catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [enabled, owner, shared, attempt, includeOwn]);
  return { error, retry: () => setAttempt(value => value + 1) };
}
