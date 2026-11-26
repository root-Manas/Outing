import { persistChangedState } from '../src/store/persistChangedState';

it('skips serializing retained chat history for transient updates and persists changes and sign-out', async () => {
  const json = jest.fn(() => ['hi']);
  const chat = { toJSON: json };
  const raw = { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() };
  const storage = persistChangedState<{ owner: string; chat: typeof chat | null }>(raw);
  for (let i = 0; i < 100; i++) {
    await storage.setItem('app', { state: { owner: 'a', chat } });
  }
  expect(json).toHaveBeenCalledTimes(1);
  expect(raw.setItem).toHaveBeenCalledTimes(1);
  await storage.setItem('app', { state: { owner: '', chat: null } });
  expect(JSON.parse(raw.setItem.mock.lastCall![1]).state).toEqual({ owner: '', chat: null });
  await storage.removeItem('app');
  await storage.setItem('app', { state: { owner: '', chat: null } });
  expect(raw.setItem).toHaveBeenCalledTimes(3);
});

it('retries after a failed write of the same state', async () => {
  const raw = { getItem: jest.fn(), setItem: jest.fn().mockRejectedValueOnce(Error('storage')), removeItem: jest.fn() };
  const storage = persistChangedState(raw);
  const v = {state: {owner: 'a'}};
  await expect(storage.setItem('app', v)).rejects.toThrow('storage');
  await storage.setItem('app', v);
  expect(raw.setItem).toHaveBeenCalledTimes(2);
});
