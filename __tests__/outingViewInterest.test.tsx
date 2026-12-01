import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { useOutingViewInterest } from '../src/features/outings/useOutingViewInterest.ts';
import { supabase } from '../src/lib/supabaseClient.ts';

let mockEnabled = true;
let mockOwner = '';
const mockApp = { currentState: 'active', handlers: new Map<string, (state?: string) => void>() };
jest.mock('react-native', () => ({ Platform: { OS: 'android' }, AppState: {
  get currentState() { return mockApp.currentState; },
  addEventListener: (event: string, fn: (state?: string) => void) => {
    mockApp.handlers.set(event, fn);
    return { remove: () => mockApp.handlers.delete(event) };
  },
} }));
jest.mock('../src/features/outings/recommendationPreferences.ts', () => ({
  useRecommendationPreferences: () => ({ enabled: mockEnabled }),
  optedInRecommendationOwner: () => mockEnabled ? mockOwner : undefined,
}));
jest.mock('../src/lib/supabaseClient.ts', () => ({ supabase: { rpc: jest.fn() } }));
const rpc = supabase.rpc as jest.Mock;
let tree: ReactTestRenderer;
function Screen({ id = 9, visible = true }: { id?: number; visible?: boolean }) {
  useOutingViewInterest(mockOwner, id, 'walk', visible);
  return null;
}
const tick = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const render = async (visible = true, id = 9) => act(async () => {
  if (tree) tree.update(<Screen visible={visible} id={id} />);
  else tree = create(<Screen visible={visible} id={id} />);
});
beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date('2030-01-01T12:00:00Z'));
  mockEnabled = true;
  mockOwner = expect.getState().currentTestName!;
  mockApp.currentState = 'active';
  rpc.mockReset().mockResolvedValue({ error: null });
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined as unknown as ReactTestRenderer;
  jest.useRealTimers();
});
it('requires one uninterrupted focused foreground interval, including Android notification-shade blur', async () => {
  await render(); await tick(7000);
  mockApp.handlers.get('blur')?.();
  await tick(9000);
  mockApp.handlers.get('focus')?.();
  await tick(4000);
  mockApp.currentState = 'background'; mockApp.handlers.get('change')?.('background');
  await tick(9000);
  mockApp.currentState = 'active'; mockApp.handlers.get('change')?.('active');
  await tick(7999);
  expect(rpc).not.toHaveBeenCalled();
  await tick(1);
  expect(rpc).toHaveBeenCalledWith('record_outing_interest_v1', { p_owner: mockOwner, p_outing: 9 });
  await render(false); await render(true, 10); await tick(8000);
  expect(rpc).toHaveBeenCalledTimes(1);
});
it('restarts after route blur and cancels when learning is disabled or the owner changes', async () => {
  await render(); await tick(7000); await render(false); await tick(9000);
  await render(); await tick(7999);
  mockEnabled = false;
  await tick(1);
  expect(rpc).not.toHaveBeenCalled();
  await render(false); mockEnabled = true; await render();
  mockOwner = 'another-account';
  await tick(8000);
  expect(rpc).not.toHaveBeenCalled();
});
it('does not restart on an ordinary rerender and retries a failed request on a later visit', async () => {
  rpc.mockResolvedValueOnce({error: 'offline'});
  await render(); await tick(6000); await render(); await tick(2000);
  expect(rpc).toHaveBeenCalledTimes(1);
  await render(false); await render(); await tick(8000);
  expect(rpc).toHaveBeenCalledTimes(2);
});
