import React from 'react';
import {act, create, type ReactTestRenderer} from 'react-test-renderer';
import {supabase} from '../src/lib/supabaseClient.ts';
import {usePeopleSuggestions} from '../src/features/people/usePeopleSuggestions.ts';

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (fn: () => void) => require('react').useEffect(fn, [fn]),
}));
jest.mock('../src/lib/supabaseClient.ts', () => ({supabase: {rpc: jest.fn()}}));

const rpc = supabase.rpc as jest.Mock;
let tree: ReactTestRenderer;
let result: ReturnType<typeof usePeopleSuggestions>;
function Probe({owner, outingId}: {owner: string; outingId?: number}) {
  result = usePeopleSuggestions(owner, {outingId, exclude: ['selected']});
  return null;
}
beforeEach(() => rpc.mockReset());
afterEach(async () => { await act(async () => tree?.unmount()); });

it.each([
  {data: [], error: null},
  {data: null, error: {code: '42501'}},
  {data: null, error: {code: 'PGRST202'}},
])('keeps a persisted outing scoped when its invite RPC returns %j', async response => {
  rpc.mockResolvedValue(response);
  await act(async () => { tree = create(<Probe owner="host" outingId={42} />); });
  expect(rpc.mock.calls).toEqual([['suggest_people_v1', {p_outing: 42, p_exclude: ['selected'], p_limit: 20}]]);
  expect(result.people).toEqual([]);
  expect(result.error).toBe(Boolean(response.error));
});

it('ignores a previous viewer response and filters excluded and duplicate fallback rows', async () => {
  let finish!: (r: unknown) => void;
  rpc.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce({data: []})
    .mockResolvedValueOnce({data: {people: ['new', 'selected', 'peer', 'peer'].map(id => ({id}))}});
  await act(async () => { tree = create(<Probe owner="old" />); });
  await act(async () => { tree.update(<Probe owner="new" />); });
  await act(async () => finish({data: [{user_id: 'private-old-peer'}]}));
  expect(result.people.map(p => p.id)).toEqual(['peer']);
});
