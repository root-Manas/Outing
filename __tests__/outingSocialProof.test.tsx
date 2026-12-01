import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { socialProofLabel, useOutingSocialProof } from '../src/features/outings/useOutingSocialProof.ts';
import { supabase } from '../src/lib/supabaseClient.ts';

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback: () => void) => require('react').useEffect(callback, [callback]),
}));
jest.mock('react-native', () => ({AppState: {currentState: 'active', addEventListener: () => ({remove() {}})}}));
jest.mock('../src/lib/supabaseClient.ts', () => ({supabase: {rpc: jest.fn()}}));
const mockState = {blockedUsers: [] as number[], attendanceWriteRevision: 0};
jest.mock('../src/store/appStore.ts', () => ({useAppStore: (selector: any) => selector(mockState)}));

it('batches eligible ids and drops stale, omitted and denied counts when identity or access changes', async () => {
  jest.useFakeTimers();
  let counts: ReadonlyMap<number, number> = new Map();
  function Screen({owner}: {owner?: string}) {
    counts = useOutingSocialProof(owner, [2, 1, 2, -1]);
    return null;
  }
  const rpc = supabase.rpc as jest.Mock;
  rpc.mockResolvedValue({data: [{id: '1', followed_going: 2, mutual_going: 1}, {id: 3, followed_going: 4}]});
  let tree!: ReactTestRenderer;
  const fetchBatch = async () => { await act(async () => { jest.advanceTimersByTime(150); }); };
  try {
    await act(async () => { tree = create(<Screen owner="first" />); });
    await fetchBatch();
    expect(rpc.mock.calls).toEqual([['get_outing_social_proof_v1', {p_ids: [1,2]}]]);
    expect([...counts]).toEqual([[1,2]]);
    mockState.blockedUsers = [8];
    await act(async () => tree.update(<Screen owner="first" />));
    expect(counts.size).toBe(0);
    rpc.mockResolvedValue({error: {code: '42501'}, data: null});
    await fetchBatch();
    expect(counts.size).toBe(0);
    rpc.mockResolvedValue({data: [{id: 2, followed_going: 1}]});
    await act(async () => tree.update(<Screen owner="second" />));
    await fetchBatch();
    expect([...counts]).toEqual([[2,1]]);
    mockState.attendanceWriteRevision++;
    await act(async () => tree.update(<Screen owner="second" />));
    expect(counts.size).toBe(0);
    await act(async () => tree.update(<Screen />));
    await fetchBatch();
    expect(rpc).toHaveBeenCalledTimes(3);
  } finally {
    await act(async () => tree?.unmount());
    jest.useRealTimers();
  }
});

it('uses the followed count alone and hides zero', () => {
  expect([undefined,0,1,4].map(socialProofLabel)).toEqual(['','','1 person you follow is going','4 people you follow are going']);
});
