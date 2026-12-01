import { NotificationItem, useAppStore } from '../../store/appStore.ts';
import { notificationId, remoteInboxId } from './notificationId.ts';
import { supabase } from '../../lib/supabaseClient.ts';

export interface InboxNotification extends NotificationItem {
  actorUid?: string;
  postId?: number;
}

let revision = 0;

const columns = 'id::text,type,message,created_at,read_at,actor_user_id,post_id,outing_id,group_id,conversation_id';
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
  const retained = new Map<string, NotificationItem>();
  for (const item of state.notifications) {
    const id = remoteInboxId(item.id);
    if (id) retained.set(id, item);
  }
  const current = () => start === revision && useAppStore.getState().session?.user?.id === owner;
  try {
    const table = supabase.from('user_notifications');
    const query = retained.size ? table.select('id::text,read_at') : table.select(columns);
    const { data, error } = await query.eq('recipient_user_id', owner)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(100);
    if (error || !data || !current()) return;
    const head: Pick<InboxRow, 'id' | 'read_at'>[] = data.filter(row => notificationId(row.id));
    const missing = head.map(row => String(row.id)).filter(id => !retained.has(id));
    let details: InboxRow[] = head.filter((row): row is InboxRow => 'created_at' in row);
    if (retained.size && missing.length) {
      const fetched = await supabase.from('user_notifications').select(columns)
        .eq('recipient_user_id', owner).in('id', missing);
      if (fetched.error || !fetched.data || !current()) return;
      details = fetched.data;
    }
    const remote: InboxNotification[] = [];
    const fresh = new Map(details.map(row => [String(row.id), row]));
    for (const row of head) {
      const id = String(row.id);
      const cached = retained.get(id);
      if (cached) {
        remote.push(cached.read === !!row.read_at && cached.id === id ? cached : { ...cached, id, read: !!row.read_at });
        continue;
      }
      const item = fresh.get(id);
      if (item) remote.push(inboxItem(item));
    }
    useAppStore.setState(state => {
      const notifications = [...remote, ...state.notifications.filter(item => typeof item.id === 'number' && item.id >= 0)];
      return notifications.length === state.notifications.length && notifications.every((item,i) => item === state.notifications[i]) ? state : { notifications };
    });
  } catch {
  }
}

interface InboxRow {
  id: string | number;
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

function inboxItem(item: InboxRow): InboxNotification {
  return { id: String(item.id), type: item.type, message: item.message || 'New activity',
    createdAt: item.created_at, read: !!item.read_at, actorUid: item.actor_user_id, postId: item.post_id,
    outingId: item.outing_id, groupId: item.group_id, chatId: item.conversation_id };
}

export async function notificationDestination(owner: string, source: string | number | InboxNotification) {
  const current = () => useAppStore.getState().session?.user?.id === owner;
  if (!current()) return null;
  try {
    let item: InboxNotification;
    if (typeof source !== 'object' || typeof source.id === 'string' || source.id < 0) {
      const id = typeof source === 'object' ? remoteInboxId(source.id) : notificationId(source);
      if (!id) return null;
      const { data, error } = await supabase.from('user_notifications').select(columns)
        .eq('recipient_user_id', owner).eq('id', id).maybeSingle();
      if (error || !data || !current() || notificationId(data.id) !== id) return null;
      item = inboxItem(data);
    } else item = source;
    if (!item.read) void markInboxRead(item.id);
    if (!['chat','chat_request','note','like','comment','follow','follow_request','outing_request',
      'outing_approved','outing_declined','safety','system'].includes(item.type)) return null;
    if ([item.chatId, item.postId, item.outingId, item.groupId].some(id => id != null && (!Number.isSafeInteger(id) || id <= 0))) return null;
    if (item.chatId && (item.type === 'chat' || item.type === 'chat_request' || item.type === 'note')) {
      if (remoteInboxId(item.id)) {
        const { data, error } = await supabase.rpc('get_my_chat_participants_v1', { p_conversation_ids: [item.chatId] });
        if (!current() || error || !Array.isArray(data) || !data.some(p => p.user_id === owner)) return null;
      }
      const thread = () => {
        const state = useAppStore.getState();
        const group = state.chatGroups.find(g => (remoteInboxId(item.id) ? g.backendConversationId : g.id) === item.chatId);
        if (group) return { name: 'ChatThread', params: { groupId: group.id } };
        const direct = state.directConversations.find(d => (remoteInboxId(item.id) ? d.backendConversationId : d.id) === item.chatId);
        return direct ? { name: 'ChatThread', params: { directId: direct.id } } : null;
      };
      if (!thread() && remoteInboxId(item.id)) await useAppStore.getState().syncChatData({ force: true });
      return current() ? thread() : null;
    }
    const shared = item.postId ? { kind: 'post', id: item.postId } : item.outingId ? { kind: 'outing', id: item.outingId }
      : item.groupId ? { kind: 'group', id: item.groupId } : null;
    if (shared) return { name: 'SharedItem', params: { ...shared, fromNotification: true } };
    if (item.actorUid) {
      const { data, error } = await supabase.rpc('get_user_profile_public_v1', { p_user_id: item.actorUid });
      if (current() && !error && Array.isArray(data) && data.some(p => p.id === item.actorUid))
        return { name: 'UserDetails', params: { userUid: item.actorUid } };
    }
    return null;
  } catch {
    return null;
  }
}

export async function markInboxRead(id?: NotificationItem['id']) {
  const state = useAppStore.getState();
  const owner = state.session?.user?.id;
  const remoteId = id === undefined ? null : remoteInboxId(id);
  if (id !== undefined && !remoteId && (typeof id === 'string' || id < 0)) return;
  if (owner && (id === undefined || remoteId)) {
    try {
      let query = supabase.from('user_notifications').update({ read_at: new Date().toISOString() })
        .eq('recipient_user_id', owner).is('read_at', null);
      if (remoteId) query = query.eq('id', remoteId);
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
  else if (remoteId) {
    useAppStore.setState(previous => ({ notifications: previous.notifications.map(item =>
      remoteInboxId(item.id) === remoteId ? { ...item, id: remoteId, read: true } : item) }));
  } else state.markNotificationRead(id);
}
