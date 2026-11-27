import { AppState } from 'react-native';
import { syncSavedPosts } from './savedPosts';
import { useAppStore } from '../store/appStore';
import { refreshNotifications } from './notificationService';
import { refreshRelationships } from './socialService';
import { refreshPushRegistration } from './pushRegistration';
import { saveProfileEdits } from './profileService';
import { flushPendingUploads, hasPendingUploads, onUploadQueued } from './uploadService';

export function startForegroundSync(owner: string) {
  let active = AppState.currentState !== 'background' && AppState.currentState !== 'inactive';
  let stopped = false;
  let lastInbox = 0;
  let nextRetry = 30_000;
  let retrying = false;
  let resumeTimer: ReturnType<typeof setTimeout> | undefined;
  let inboxTimer: ReturnType<typeof setTimeout> | undefined;
  let uploadTimer: ReturnType<typeof setTimeout> | undefined;
  const current = () => active && !stopped && useAppStore.getState().session?.user?.id === owner;
  function scheduleUpload() {
    if (!current() || uploadTimer) return;
    uploadTimer = setTimeout(() => { uploadTimer = undefined; void retryUploads(); }, nextRetry);
  }
  async function retryUploads() {
    if (!current() || retrying) return;
    retrying = true;
    try {
      if (!(await hasPendingUploads(owner)) || !current()) return;
      await flushPendingUploads({
        currentUserId: owner,
        onAvatarUploaded: url => saveProfileEdits(owner, { avatarUrl: url }),
      });
      if (await hasPendingUploads(owner)) scheduleUpload();
    } catch {
      scheduleUpload();
    } finally {
      nextRetry = uploadTimer ? Math.min(nextRetry * 2, 15 * 60_000) : 30_000;
      retrying = false;
    }
  }
  function refreshInbox() {
    if (!current()) return;
    lastInbox = Date.now();
    void refreshNotifications(owner);
  }
  function refresh() {
    if (!current()) return;
    if (inboxTimer !== undefined) clearTimeout(inboxTimer);
    inboxTimer = undefined;
    refreshInbox();
    void syncSavedPosts(owner).catch(() => {});
    void refreshRelationships(owner).catch(() => {});
    void refreshPushRegistration(owner).catch(() => {});
    void retryUploads();
  }
  function clearTimers() {
    if (resumeTimer !== undefined) clearTimeout(resumeTimer);
    if (inboxTimer !== undefined) clearTimeout(inboxTimer);
    if (uploadTimer !== undefined) clearTimeout(uploadTimer);
    resumeTimer = inboxTimer = uploadTimer = undefined;
  }

  const removeQueue = onUploadQueued(queuedOwner => {
    if (queuedOwner === owner) scheduleUpload();
  });
  // The active chat transport already delivers unread changes. Coalesce bursts into
  // one badge refresh; an idle session never wakes up just to check the inbox.
  const unsubscribe = useAppStore.subscribe((next, prev) => {
    if (!current() || inboxTimer) return;
    const unread = (rows: { unreadCount?: number }[]) => rows.reduce((sum, row) => sum + (row.unreadCount || 0), 0);
    if ((next.directConversations !== prev.directConversations && unread(next.directConversations) > unread(prev.directConversations)) ||
        (next.chatGroups !== prev.chatGroups && unread(next.chatGroups) > unread(prev.chatGroups))) {
      inboxTimer = setTimeout(() => { inboxTimer = undefined; refreshInbox(); }, Math.max(2_000, lastInbox + 30_000 - Date.now()));
    }
  });
  const appState = AppState.addEventListener('change', state => {
    if (state === 'active' && !active) {
      active = true;
      nextRetry = 30_000;
      resumeTimer = setTimeout(refresh, Math.floor(Math.random() * 4_000));
    } else if (state !== 'active') {
      active = false;
      clearTimers();
    }
  });
  refresh();
  return () => {
    stopped = true;
    clearTimers();
    removeQueue();
    unsubscribe();
    appState.remove();
  };
}
