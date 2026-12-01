jest.mock('../src/features/feed/savedPosts.ts', () => ({syncSavedPosts: jest.fn(async () => {})}));
import { AppState } from 'react-native';
import { startForegroundSync } from '../src/features/session/foregroundSync.ts';
import { useAppStore } from '../src/store/appStore.ts';
import { refreshNotifications } from '../src/features/notifications/notificationService.ts';
import { refreshRelationships } from '../src/features/people/socialService.ts';
import { hasPendingUploads, flushPendingUploads, onUploadQueued } from '../src/features/media/uploadService.ts';

jest.mock('react-native', () => ({ AppState: { currentState: 'active', addEventListener: jest.fn() } }));
jest.mock('../src/store/appStore.ts', () => ({ useAppStore: { getState: jest.fn(), subscribe: jest.fn() } }));
jest.mock('../src/features/notifications/notificationService.ts', () => ({ refreshNotifications: jest.fn() }));
jest.mock('../src/features/people/socialService.ts', () => ({ refreshRelationships: jest.fn(async () => {}) }));
jest.mock('../src/features/notifications/pushRegistration.ts', () => ({ refreshPushRegistration: jest.fn(async () => {}) }));
jest.mock('../src/features/people/profileService.ts', () => ({ saveProfileEdits: jest.fn() }));
jest.mock('../src/features/media/uploadService.ts', () => ({
  hasPendingUploads: jest.fn(), flushPendingUploads: jest.fn(async () => {}), onUploadQueued: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  (useAppStore.getState as jest.Mock).mockReturnValue({ session: {user: {id: 'owner'}} });
  (useAppStore.subscribe as jest.Mock).mockReturnValue(jest.fn());
  (AppState.addEventListener as jest.Mock).mockReturnValue({ remove: jest.fn() });
  (onUploadQueued as jest.Mock).mockReturnValue(jest.fn());
  (hasPendingUploads as jest.Mock).mockResolvedValue(false);
});
afterEach(() => jest.useRealTimers());

it('does zero additional remote work during an idle hour and coalesces activity and resume', async () => {
  const stop = startForegroundSync('owner');
  const appState = (AppState.addEventListener as jest.Mock).mock.calls[0][1];
  const change = (useAppStore.subscribe as jest.Mock).mock.calls[0][0];
  await jest.advanceTimersByTimeAsync(60 * 60_000);
  expect(refreshNotifications).toHaveBeenCalledTimes(1);
  expect(refreshRelationships).toHaveBeenCalledTimes(1);

  const prev = { directConversations: [{ unreadCount: 0 }], chatGroups: [] };
  const next = { directConversations: [{ unreadCount: 1 }], chatGroups: [] };
  change(next, prev);
  change(next, prev);
  await jest.advanceTimersByTimeAsync(3000);
  expect(refreshNotifications).toHaveBeenCalledTimes(2);
  expect(refreshRelationships).toHaveBeenCalledTimes(1);

  appState('background');
  change(next, prev);
  await jest.advanceTimersByTimeAsync(60_000);
  expect(refreshNotifications).toHaveBeenCalledTimes(2);
  appState('active'); appState('active');
  await jest.advanceTimersByTimeAsync(4000);
  expect(refreshNotifications).toHaveBeenCalledTimes(3);
  expect(refreshRelationships).toHaveBeenCalledTimes(2);
  stop();
});

it('only retries pending uploads for the active owner and stops when the queue drains', async () => {
  const stop = startForegroundSync('owner');
  await jest.advanceTimersByTimeAsync(0);
  const queued = (onUploadQueued as jest.Mock).mock.calls[0][0];
  queued('another-account');
  await jest.advanceTimersByTimeAsync(60_000);
  expect(flushPendingUploads).not.toHaveBeenCalled();
  (hasPendingUploads as jest.Mock).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  queued('owner'); queued('owner');
  await jest.advanceTimersByTimeAsync(60_000);
  expect(flushPendingUploads).toHaveBeenCalledTimes(1);
  await jest.advanceTimersByTimeAsync(60 * 60_000);
  expect(flushPendingUploads).toHaveBeenCalledTimes(1);
  stop();
});
