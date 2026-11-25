import { NotificationItem, useAppStore } from '../store/appStore';
import { supabase } from './supabaseClient';

export interface InboxNotification extends NotificationItem {
  actorUid?: string;
  postId?: number;
}

let revision = 0;

export async function refreshNotifications(owner: string) {
  const start = ++revision;
  try {
    const { data, error } = await supabase.from('user_notifications')
      .select('id,type,message,created_at,read_at,actor_user_id,post_id,outing_id,group_id,conversation_id')
      .eq('recipient_user_id', owner).order('created_at', { ascending: false }).limit(100);
    if (error || !data || start !== revision || useAppStore.getState().session?.user?.id !== owner) return;
    const remote: InboxNotification[] = data.map(row => ({
      // Local notifications use positive IDs. Keep database IDs distinct when merging.
      id: -Number(row.id),
      type: row.type,
      message: row.message || 'New activity',
      createdAt: row.created_at,
      read: !!row.read_at,
      actorUid: row.actor_user_id,
      postId: row.post_id,
      outingId: row.outing_id,
      groupId: row.group_id,
      chatId: row.conversation_id,
    }));
    useAppStore.setState(state => ({ notifications: [...remote, ...state.notifications.filter(item => item.id >= 0)] }));
  } catch {
    // Keep the last successful inbox when the network is unavailable.
  }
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
