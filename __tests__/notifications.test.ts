import { refreshNotifications, markInboxRead } from '../src/services/notificationService';
import { useAppStore } from '../src/store/appStore';
import { supabase } from '../src/services/supabaseClient';

jest.mock('../src/services/supabaseClient', () => ({ supabase: { from: jest.fn() } }));
jest.mock('../src/store/appStore', () => ({ useAppStore: { getState: jest.fn(), setState: jest.fn() } }));

const local = { id: 1, read: false };
const state = {
  session: { user: { id: 'a' } }, notifications: [local], markNotificationRead: jest.fn(),
  markAllNotificationsRead: jest.fn(), addError: jest.fn(),
};

beforeEach(() => {
  jest.clearAllMocks();
  state.session.user.id = 'a';
  (useAppStore.getState as jest.Mock).mockReturnValue(state);
});

it('merges remote notifications without colliding with device IDs', async () => {
  const rows = [{ id: 1, message: 'New follower', actor_user_id: 'b', read_at: null }];
  const query = { select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(), limit: jest.fn().mockResolvedValue({ data: rows }) };
  (supabase.from as jest.Mock).mockReturnValue(query);
  await refreshNotifications('a');
  expect(query.eq).toHaveBeenCalledWith('recipient_user_id', 'a');
  const update = (useAppStore.setState as jest.Mock).mock.calls[0][0];
  expect(update(state).notifications).toEqual([expect.objectContaining({ id: -1, actorUid: 'b', read: false }), local]);
});

it('keeps a notification unread if the backend rejects the update', async () => {
  const query = { update: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
    is: jest.fn().mockReturnThis(), error: { code: 'failed' } };
  (supabase.from as jest.Mock).mockReturnValue(query);
  await markInboxRead(-3);
  expect(query.eq).toHaveBeenCalledWith('id', 3);
  expect(state.addError).toHaveBeenCalled();
  expect(state.markNotificationRead).not.toHaveBeenCalled();
});
