import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { localDayRange, useDayOutings } from '../src/services/useDayOutings';
import { supabase } from '../src/services/supabaseClient';

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('../src/services/supabaseClient', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('../src/store/appStore', () => ({
  useAppStore: Object.assign((select: (s: typeof mockState) => unknown) => select(mockState), { getState: () => mockState }),
  localOutingSchedule: (at: string) => ({ date: at.slice(0, 10), time: '12:00' }),
  mapAttendanceStatus: (s: string) => s, parseOutingDescription: () => ({ location: '', details: '' }),
  stableUserIdFromUuid: () => 1,
}));

const mockState = { currentUserId: 2, session: { user: { id: 'owner' } }, attendanceWriteRevision: 0 };
const rpc = supabase.rpc as jest.Mock;
const row = (id: number) => ({ id, title: 'Park walk', start_time: '2030-03-10T12:00:00Z', viewer_status: null });
let page: ReturnType<typeof useDayOutings>;
let tree: ReactTestRenderer;
function Probe({ day, owner = 'owner' }: { day: string; owner?: string }) {
  page = useDayOutings(owner, day, true);
  return null;
}
function nextRequest() {
  let finish!: (response: unknown) => void;
  const pending = new Promise(resolve => { finish = resolve; });
  const abortSignal = jest.fn(() => pending);
  rpc.mockReturnValueOnce({ abortSignal });
  return { finish, abortSignal };
}
beforeEach(() => { rpc.mockReset(); mockState.session.user.id = 'owner'; });
afterEach(async () => { await act(async () => tree?.unmount()); });

it('uses both local midnight offsets, including daylight-saving transitions', () => {
  for (const [day, month, date] of [['2030-03-10', 2, 10], ['2030-11-03', 10, 3]] as const) {
    const { from, until } = localDayRange(day);
    expect(from).toBe(new Date(2030, month, date).toISOString());
    expect(until).toBe(new Date(2030, month, date + 1).toISOString());
    if (Intl.DateTimeFormat().resolvedOptions().timeZone === 'America/New_York') {
      expect((Date.parse(until) - Date.parse(from)) / 3600000).toBe(month === 2 ? 23 : 25);
    }
  }
});
it('drops stale dates and account replies even when transport delivers them after cancellation', async () => {
  const old = nextRequest(), current = nextRequest(), other = nextRequest();
  await act(async () => { tree = create(<Probe day="2030-03-09" />); });
  await act(async () => tree.update(<Probe day="2030-03-10" />));
  expect(old.abortSignal.mock.calls[0]).toBeDefined();
  await act(async () => old.finish({ data: [row(91)] }));
  expect(page.cards).toEqual([]);
  expect(page.loading).toBe(true);
  mockState.session.user.id = 'other';
  await act(async () => tree.update(<Probe day="2030-03-10" owner="other" />));
  await act(async () => current.finish({ data: [row(92)] }));
  expect(page.cards).toEqual([]);
  await act(async () => other.finish({ data: [] }));
  expect(page.loading).toBe(false);
  expect(page.error).toBe(false);
});
it('retries a failed next page with its same timestamp and ID and no duplicated lookahead', async () => {
  const first = nextRequest(), failed = nextRequest(), retry = nextRequest();
  await act(async () => { tree = create(<Probe day="2030-03-10" />); });
  await act(async () => first.finish({ data: Array.from({ length: 25 }, (_, i) => row(i + 1)) }));
  expect(page.cards).toHaveLength(24);
  await act(async () => { void page.load(true); });
  await act(async () => failed.finish({ error: 'offline' }));
  expect(page.error).toBe(true);
  expect(page.cards).toHaveLength(24);
  await act(async () => { void page.load(true); });
  await act(async () => retry.finish({ data: [row(25)] }));
  expect(rpc.mock.calls[2]).toEqual(rpc.mock.calls[1]);
  expect(rpc.mock.calls[2][1]).toMatchObject({p_after_id:24,p_after:row(24).start_time});
  expect(page.cards?.map(c => c.id)).toEqual(Array.from({length:25}, (_,i) => i+1));
});
