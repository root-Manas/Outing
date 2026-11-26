import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useState } from 'react';
import { normalizeMediaUrl, type Post, useAppStore } from '../store/appStore';
import { supabase } from './supabaseClient';

type Pending = Record<string, boolean>;
const disk = new Map<string, Promise<unknown>>();
const running = new Map<string, Promise<void>>();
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
  // An empty journal is also the durable marker that this install imported its legacy IDs.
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

export function syncSavedPosts(owner: string): Promise<void> {
  const current = running.get(owner);
  if (current) return current;
  if (!ownerIsActive(owner)) return Promise.resolve();
  const request = synchronize(owner).finally(() => running.delete(owner));
  running.set(owner, request);
  return request;
}

async function synchronize(owner: string) {
  while (ownerIsActive(owner)) {
    const revision = revisions.get(owner) || 0;
    const legacy = useAppStore.getState().savedPosts;
    const pending = await serialize(owner, () => loadPending(owner, legacy));
    if (!ownerIsActive(owner)) return;
    const batch = Object.entries(pending).slice(0, 250);
    const {data, error} = await supabase.rpc('sync_saved_posts_v1', {
      p_owner: owner,
      p_save: batch.filter(([,v]) => v).map(([id]) => Number(id)),
      p_remove: batch.filter(([,v]) => !v).map(([id]) => Number(id)),
    });
    if (error || !Array.isArray(data)) return;
    const remaining = await serialize(owner, async () => {
      const latest = await loadPending(owner, legacy);
      for (const [id, value] of batch) if (latest[id] === value) delete latest[id];
      if (batch.length) await AsyncStorage.setItem(storageKey(owner), JSON.stringify(latest));
      return Object.keys(latest).length;
    });
    if (remaining || revision !== (revisions.get(owner) || 0)) continue;
    if (ownerIsActive(owner)) useAppStore.setState({ savedPosts: data.map(Number) });
    return;
  }
}

// Fetch only saved items outside the ranked feed when a saved view is open.
export function useSavedPostList(owner: string | undefined, ids: number[], posts: Post[], limit: number) {
  const [extra, setExtra] = useState<{owner: string; rows: Post[]}>();
  const wanted = useMemo(() => ids.slice(0, limit), [ids, limit]);
  const byId = useMemo(() => new Map(posts.map(p => [p.id, p])), [posts]);
  const missing = wanted.filter(id => !byId.has(id)).join(',');
  useEffect(() => {
    let active = true;
    if (!owner || !missing) return;
    const fetch = async () => {
      const unseen = missing.split(',').map(Number);
      const rows: Post[] = [];
      for (let i=0; i<unseen.length && active; i+=50) {
        const { data, error } = await supabase.rpc('read_saved_posts_v1', {p_ids: unseen.slice(i,i+50)});
        if (error || !active) return;
        for (const row of data || []) if (row) rows.push({
          id: row.id, authorUserId: row.user_id, user: row.author_name, avatar: row.author_name?.slice(0,2).toUpperCase() || '',
          avatarUrl: normalizeMediaUrl(row.author_avatar_url), activity: row.activity_id,
          time: new Date(row.created_at).toLocaleDateString(), text: row.text, likes: row.likes_count,
          comments: row.comments_count, likedByUser: row.liked_by_me, location: row.location_name,
          mediaUrl: normalizeMediaUrl(row.media_url), mediaKind: row.media_kind, outingId: row.outing_id,
        });
      }
      if (active) setExtra({owner, rows});
    };
    void fetch().catch(() => {});
    return () => { active=false; };
  }, [owner, missing]);
  return useMemo(() => {
    const found = new Map(extra && extra.owner === owner ? extra.rows.map(p => [p.id, p]) : []);
    return wanted.map(id => byId.get(id) || found.get(id)).filter((p): p is Post => !!p);
  }, [byId, extra, owner, wanted]);
}
