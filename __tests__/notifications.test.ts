import { notificationDestination, refreshNotifications, markInboxRead } from '../src/features/notifications/notificationService.ts';
import { useAppStore } from '../src/store/appStore.ts';
import { supabase } from '../src/lib/supabaseClient.ts';

jest.mock('../src/lib/supabaseClient.ts', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('../src/store/appStore.ts', () => ({ useAppStore: { getState: jest.fn(), setState: jest.fn() } }));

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
  const rows = [{ id: 1, message: 'New follower', actor_user_id: 'b', created_at: '2026-01-01', read_at: null }];
  const query = { select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(), limit: jest.fn().mockResolvedValue({ data: rows }) };
  (supabase.from as jest.Mock).mockReturnValue(query);
  await refreshNotifications('a');
  expect(query.eq).toHaveBeenCalledWith('recipient_user_id', 'a');
  const update = (useAppStore.setState as jest.Mock).mock.calls[0][0];
  expect(update(state).notifications).toEqual([expect.objectContaining({ id: '1', actorUid: 'b', read: false }), local]);
});

it('keeps a notification unread if the backend rejects the update', async () => {
  const query = { update: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
    is: jest.fn().mockReturnThis(), error: { code: 'failed' } };
  (supabase.from as jest.Mock).mockReturnValue(query);
  await markInboxRead(-3);
  expect(query.eq).toHaveBeenCalledWith('id', '3');
  expect(state.addError).toHaveBeenCalled();
  expect(state.markNotificationRead).not.toHaveBeenCalled();
});


it('keeps device rows, reconciles remote reads and deletions, and downloads only new details', async () => {
  const previous = [local, { id: -5, read: false }, { id: -4, read: false }];
  const cachedState = { ...state, notifications: previous };
  (useAppStore.getState as jest.Mock).mockReturnValue(cachedState);
  const head = { select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(), order: jest.fn().mockReturnThis(),
    limit: jest.fn().mockResolvedValue({ data: [{id: 6, read_at: null}, {id: 5, read_at: 'today'}] }) };
  const details = { select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
    in: jest.fn().mockResolvedValue({data: [{id: 6, type: 'chat', message: 'New', read_at: null}]}) };
  (supabase.from as jest.Mock).mockReturnValueOnce(head).mockReturnValueOnce(details);
  await Promise.all([refreshNotifications('a'), refreshNotifications('a')]);
  expect(head.select).toHaveBeenCalledWith('id::text,read_at');
  expect(details.in).toHaveBeenCalledWith('id', ['6']);
  const update = (useAppStore.setState as jest.Mock).mock.calls[0][0];
  expect(update(cachedState).notifications).toEqual([expect.objectContaining({id:'6'}), {id:'5',read:true}, local]);
});

function notificationRow(row: object | null) {
  const query = { select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn().mockResolvedValue({ data: row && { id: 2, read_at: 'today', ...row } }) };
  (supabase.from as jest.Mock).mockReturnValue(query);
  return query;
}

test.each([['post_id','post','comment'],['outing_id','outing','system'],['group_id','group','system']])(
  'recipient records open %s through the shared access check', async (field,kind,type) => {
    const q = notificationRow({ [field]: 7, type });
    expect(await notificationDestination('a',2)).toEqual({name:'SharedItem',params:{kind,id:7,fromNotification:true}});
    expect(q.eq.mock.calls).toEqual([['recipient_user_id','a'],['id','2']]);
  });

it('a notification from another recipient cannot open a destination', async () => {
  notificationRow(null);
  expect(await notificationDestination('a',2)).toBeNull();
  expect(supabase.rpc).not.toHaveBeenCalled();
});

it('chat opens only after verifying current participation', async () => {
  notificationRow({type:'chat',conversation_id:9});
  (useAppStore.getState as jest.Mock).mockReturnValue({...state,chatGroups:[],directConversations:[{id:4,backendConversationId:9}]});
  (supabase.rpc as jest.Mock).mockResolvedValueOnce({data:[]}).mockResolvedValueOnce({data:[{user_id:'a'}]});
  expect(await notificationDestination('a',2)).toBeNull();
  expect(await notificationDestination('a',2)).toEqual({name:'ChatThread',params:{directId:4}});
});

it('requires the actor profile to remain visible to the signed-in viewer', async () => {
  notificationRow({type:'follow',actor_user_id:'b'});
  (supabase.rpc as jest.Mock).mockResolvedValueOnce({data:[]}).mockResolvedValueOnce({data:[{id:'b'}]});
  expect(await notificationDestination('a',2)).toBeNull();
  expect(await notificationDestination('a',2)).toEqual({name:'UserDetails',params:{userUid:'b'}});
});

it('keeps future or unsupported event types in the inbox', async () => {
  notificationRow({type:'unknown',post_id:3});
  expect(await notificationDestination('a',2)).toBeNull();
});

it('looks up and marks the exact 64-bit notification without touching adjacent rows', async () => {
  const id = '9223372036854775807';
  const lookup = { select:jest.fn().mockReturnThis(),eq:jest.fn().mockReturnThis(),
    maybeSingle:jest.fn().mockResolvedValue({data:{id,read_at:null,type:'comment',post_id:2}}) };
  const update = {update:jest.fn().mockReturnThis(),eq:jest.fn().mockReturnThis(),is:jest.fn().mockReturnThis()};
  (supabase.from as jest.Mock).mockReturnValueOnce(lookup).mockReturnValueOnce(update);
  expect(await notificationDestination('a',id)).toEqual({name:'SharedItem',params:{kind:'post',id:2,fromNotification:true}});
  expect(lookup.select.mock.calls[0][0]).toContain('id::text');
  expect(lookup.eq).toHaveBeenCalledWith('id',id);
  expect(update.eq).toHaveBeenCalledWith('id',id);
  const merge = (useAppStore.setState as jest.Mock).mock.calls[0][0];
  expect(merge({...state,notifications:[{id,read:false},{id:'9223372036854775806',read:false}]}).notifications)
    .toEqual([{id,read:true},{id:'9223372036854775806',read:false}]);
});

it('never queries with a rounded legacy numeric notification id', async () => {
  expect(await notificationDestination('a',{id:-9223372036854776000} as any)).toBeNull();
  await markInboxRead(-9223372036854776000);
  expect(supabase.from).not.toHaveBeenCalled();
});
