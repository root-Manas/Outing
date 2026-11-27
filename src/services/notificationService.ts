import { NotificationItem, useAppStore } from '../store/appStore';
import { supabase } from './supabaseClient';

export interface InboxNotification extends NotificationItem {
  actorUid?: string;
  postId?: number;
}

let revision = 0;

const columns = 'id,type,message,created_at,read_at,actor_user_id,post_id,outing_id,group_id,conversation_id';
let inFlight: { owner: string; request: Promise<void> } | undefined;

export function refreshNotifications(owner: string) {
  if (inFlight?.owner === owner) return inFlight.request;
  const request = readInbox(owner).finally(() => {
    if (inFlight?.request === request) inFlight = undefined;
  });
  inFlight = { owner, request };
  return request;
}

async function readInbox(owner: string) {
  const state = useAppStore.getState();
  if (state.session?.user?.id !== owner) return;
  const start = ++revision;
  const retained = new Map(state.notifications.filter(item => item.id < 0).map(item => [-item.id, item]));
  const current = () => start === revision && useAppStore.getState().session?.user?.id === owner;
  try {
    // Always reconcile the newest 100 IDs and their read flags. Cross-device reads,
    // deletes and late commits are visible even when their ID predates our last visit.
    const table = supabase.from('user_notifications');
    const query = retained.size ? table.select('id,read_at') : table.select(columns);
    const { data, error } = await query.eq('recipient_user_id', owner)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(100);
    if (error || !data || !current()) return;
    const head: Pick<InboxRow, 'id' | 'read_at'>[] = data;
    const missing = head.filter(row => !retained.has(Number(row.id))).map(row => row.id);
    let details: InboxRow[] = head.filter((row): row is InboxRow => 'created_at' in row);
    if (retained.size && missing.length) {
      const fetched = await supabase.from('user_notifications').select(columns)
        .eq('recipient_user_id', owner).in('id', missing);
      if (fetched.error || !fetched.data || !current()) return;
      details = fetched.data;
    }
    const remote: InboxNotification[] = [];
    const fresh = new Map(details.map(row => [Number(row.id), row]));
    for (const row of head) {
      const id = Number(row.id);
      const cached = retained.get(id);
      if (cached) {
        remote.push(cached.read === !!row.read_at ? cached : { ...cached, read: !!row.read_at });
        continue;
      }
      const item = fresh.get(id);
      if (item) remote.push({
        id: -id, type: item.type, message: item.message || 'New activity', createdAt: item.created_at,
        read: !!item.read_at, actorUid: item.actor_user_id, postId: item.post_id,
        outingId: item.outing_id, groupId: item.group_id, chatId: item.conversation_id,
      });
    }
    useAppStore.setState(state => {
      const notifications = [...remote, ...state.notifications.filter(item => item.id >= 0)];
      return notifications.length === state.notifications.length && notifications.every((item,i) => item === state.notifications[i]) ? state : { notifications };
    });
  } catch {
    // Retain the last successful inbox until the next focus or resume.
  }
}

interface InboxRow {
  id: number;
  type: NotificationItem['type'];
  message: string | null;
  created_at: string;
  read_at: string | null;
  actor_user_id?: string;
  post_id?: number;
  outing_id?: number;
  group_id?: number;
  conversation_id?: number;
}

export async function markInboxRead(id?: number) {
  const state = useAppStore.getState();
  const owner = state.session?.user?.id;
  if (owner && (id === undefined || id < 0)) {
    try {
      let query = supabase.from('user_notifications').update({ read_at: new Date().toISOString() })
        .eq('recipient_user_id', owner).is('read_at', null);
      if (id !== undefined) query = query.eq('id', -id);
      const { error } = await query;
      if (owner !== useAppStore.getState().session?.user?.id) return;
      if (error) throw error;
      ++revision;
    } catch {
      if (owner === useAppStore.getState().session?.user?.id) state.addError('Unable to mark notifications as read. Please try again.');
      return;
    }
  }
  if (id === undefined) state.markAllNotificationsRead();
  else state.markNotificationRead(id);
}
