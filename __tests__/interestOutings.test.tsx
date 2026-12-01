import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { useInterestOutings } from '../src/features/outings/useInterestOutings.ts';
import { supabase } from '../src/lib/supabaseClient.ts';

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('../src/lib/supabaseClient.ts', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('../src/store/appStore.ts', () => ({
  useAppStore: Object.assign((select: (state: typeof mockState) => unknown) => select(mockState), {getState: () => mockState}),
  localOutingSchedule: () => ({date:'2030-01-01', time:'12:00'}), mapAttendanceStatus: (status: string) => status,
  parseOutingDescription: () => ({details:'', location:'Park'}), stableUserIdFromUuid: () => 7,
}));
const mockState = { session:{user:{id:'one'}}, currentUserId:7, attendanceWriteRevision:0 };
const rpc = supabase.rpc as jest.Mock;
let cards: ReturnType<typeof useInterestOutings>;
let tree: ReactTestRenderer;
function Probe({ owner, enabled }: {owner:string;enabled:boolean}) {
  cards = useInterestOutings(owner,['music','walk'],{hike:0.9,run:-1},enabled,0);
  return null;
}
afterEach(async () => { await act(async () => tree?.unmount()); rpc.mockReset(); });
it('supplements For you from the strongest learned and declared activities and skips retrieval on All', async () => {
  rpc.mockImplementation((_name, args) => ({abortSignal: async () => ({data:[{
    id:args.p_activity==='hike' ? 101 : 102, title:args.p_activity, activity_id:args.p_activity,
    host_id:'two', start_time:'2030-01-01T12:00:00Z', attending_count:1, max_attendees:4,
  }],error:null})}));
  await act(async () => {tree=create(<Probe owner="one" enabled={false} />);});
  expect(rpc).not.toHaveBeenCalled();
  await act(async () => tree.update(<Probe owner="one" enabled />));
  expect(rpc.mock.calls.map(c=>c[1].p_activity)).toEqual(['hike','music']);
  expect(cards.map(card=>card.id)).toEqual([101,102]);
  await act(async () => tree.update(<Probe owner="one" enabled={false}/>));
  expect(cards).toEqual([]);
});
