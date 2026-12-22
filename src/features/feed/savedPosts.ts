import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { normalizeMediaUrl, type Post, useAppStore } from '../../store/appStore.ts';
import { supabase } from '../../lib/supabaseClient.ts';

type Pending = Record<string, boolean>;
const disk = new Map<string, Promise<unknown>>();
const running = new Map<string, Promise<boolean>>();
const revisions = new Map<string, number>();
const ownerIsActive = (owner: string) => useAppStore.getState().session?.user.id === owner;

function serialize<T>(owner: string, work: () => Promise<T>): Promise<T> {
  const previous = disk.get(owner) || Promise.resolve();
  const next = previous.catch(() => {}).then(work);
  disk.set(owner, next);
  const cleanup = () => { if (disk.get(owner) === next) disk.delete(owner); };
  void next.then(cleanup, cleanup);
  return next;
}

const storageKey = (owner: string) => '@outing.saved-posts.v1/' + owner;
async function loadPending(owner: string, legacy: number[]): Promise<Pending> {
  const raw = await AsyncStorage.getItem(storageKey(owner));
  if (raw !== null) return JSON.parse(raw);
  const pending = Object.fromEntries(legacy.map(id => [id, true]));
  await AsyncStorage.setItem(storageKey(owner), JSON.stringify(pending));
  return pending;
}

export function queueSavedPost(owner: string, id: number, desired: boolean, legacy: number[]) {
  revisions.set(owner, (revisions.get(owner) || 0) + 1);
  return serialize(owner, async () => {
    const pending = await loadPending(owner, legacy);
    pending[id] = desired;
    await AsyncStorage.setItem(storageKey(owner), JSON.stringify(pending));
  }).then(() => syncSavedPosts(owner));
}

export function syncSavedPosts(owner: string): Promise<boolean> {
  const current = running.get(owner);
  if (current) return current;
  if (!ownerIsActive(owner)) return Promise.resolve(false);
  const request = synchronize(owner).finally(() => running.delete(owner));
  running.set(owner, request);
  return request;
}

async function synchronize(owner: string) {
  while (ownerIsActive(owner)) {
    const revision = revisions.get(owner) || 0;
    const legacy = useAppStore.getState().savedPosts;
    const pending = await serialize(owner, () => loadPending(owner, legacy));
    if (!ownerIsActive(owner)) return false;
    const batch = Object.entries(pending).slice(0, 250);
    const {data, error} = await supabase.rpc('sync_saved_posts_v1', {
      p_owner: owner,
      p_save: batch.filter(([,v]) => v).map(([id]) => Number(id)),
      p_remove: batch.filter(([,v]) => !v).map(([id]) => Number(id)),
    });
    if (error || !Array.isArray(data)) return false;
    const remaining = await serialize(owner, async () => {
      const latest = await loadPending(owner, legacy);
      for (const [id, value] of batch) if (latest[id] === value) delete latest[id];
      if (batch.length) await AsyncStorage.setItem(storageKey(owner), JSON.stringify(latest));
      return Object.keys(latest).length;
    });
    if (remaining || revision !== (revisions.get(owner) || 0)) continue;
    if (ownerIsActive(owner)) useAppStore.setState({ savedPosts: data.map(Number) });
    return ownerIsActive(owner);
  }
  return false;
}

const savedPostListeners = new Set<(postId: number, text: string) => void>();

export function updateCachedSavedPost(postId: number, text: string) {
  for (const listener of savedPostListeners) listener(postId, text);
}

export function useSavedPostList(owner: string | undefined, ids: number[], posts: Post[], limit: number) {
  const [revision, setRevision] = useState(0);
  const retry = useCallback(() => setRevision(value => value + 1), []);
  const byId = useMemo(() => new Map(posts.map(p => [p.id, p])), [posts]);
  const wanted = useMemo(() => ids.slice(0, limit), [ids, limit]);
  const missing = wanted.filter(id => !byId.has(id)).join(',');
  const scope = JSON.stringify([owner, limit > 0, revision]);
  const key = JSON.stringify([scope, missing]);
  const pendingCaptions = useRef(new Map<number, string | undefined>());
  const cache = useRef({scope, rows: new Map<number, Post | null>()});
  const [loaded, setLoaded] = useState<{key: string; scope: string; rows: ReadonlyMap<number, Post | null>; failed: boolean}>();

  useEffect(() => {
    const onUpdate = (postId: number, text: string) => {
      if (pendingCaptions.current.has(postId)) pendingCaptions.current.set(postId, text);
      const existing = cache.current.rows.get(postId);
      if (existing) cache.current.rows.set(postId, { ...existing, text });
      setLoaded((prev) => {
        if (!prev) return prev;
        const row = prev.rows.get(postId);
        if (!row) return prev;
        const next = new Map(prev.rows);
        next.set(postId, { ...row, text });
        return { ...prev, rows: next };
      });
    };
    savedPostListeners.add(onUpdate);
    return () => { savedPostListeners.delete(onUpdate); };
  }, []);

  useEffect(() => {
    if (cache.current.scope !== scope) cache.current = {scope, rows: new Map()};
    if (!owner || !missing) return;
    let active = true;
    const rows = cache.current.rows;
    const captionsRef = pendingCaptions.current;
    async function load() {
      const pending = missing.split(',').map(Number).filter(id => !rows.has(id));
      for (const id of pending) captionsRef.set(id, undefined);
      for (let i = 0; i < pending.length; i += 50) {
        const batch = pending.slice(i, i + 50);
        const {data, error} = await supabase.rpc('read_saved_posts_v1', {p_ids: batch});
        if (!active) return;
        if (error || !Array.isArray(data)) throw new Error('Saved posts unavailable');
        batch.forEach(id => rows.set(id, null));
        for (const row of data) if (row && batch.includes(row.id)) rows.set(row.id, {
          id: row.id, authorUserId: row.user_id, user: row.author_name, avatar: row.author_name?.slice(0,2).toUpperCase() || '',
          avatarUrl: normalizeMediaUrl(row.author_avatar_url), activity: row.activity_id,
          time: new Date(row.created_at).toLocaleDateString(), text: captionsRef.get(row.id) ?? row.text, likes: row.likes_count,
          comments: row.comments_count, likedByUser: row.liked_by_me, location: row.location_name,
          mediaUrl: normalizeMediaUrl(row.media_url), mediaKind: row.media_kind, outingId: row.outing_id,
        });
        for (const id of batch) captionsRef.delete(id);
      }
      if (active) setLoaded({key, scope, rows: new Map(rows), failed: false});
    }
    void load().catch(() => { if (active) setLoaded({key, scope, rows: new Map(rows), failed: true}); });
    return () => { active = false; captionsRef.clear(); };
  }, [owner, missing, scope, key]);
  const items = useMemo(() => {
    const found = loaded?.scope === scope ? loaded.rows : undefined;
    return owner ? wanted.map(id => byId.get(id) ?? found?.get(id)).filter((p): p is Post => !!p) : [];
  }, [byId, wanted, owner, scope, loaded]);
  return {items, loading: !!owner && !!missing && loaded?.key !== key, error: loaded?.key === key && loaded.failed, retry};
}
