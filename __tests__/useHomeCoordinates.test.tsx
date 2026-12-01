import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { AppState } from 'react-native';
import { useHomeCoordinates } from '../src/features/outings/useHomeCoordinates.ts';
import { readHomeLocationFix } from '../src/features/outings/locationService.ts';

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('react-native', () => ({ AppState: { currentState: 'active', addEventListener: jest.fn() } }));
jest.mock('../src/features/outings/locationService.ts', () => ({ HOME_FIX_MAX_AGE_MS: 60_000, readHomeLocationFix: jest.fn() }));

const read = jest.mocked(readHomeLocationFix);
const point = { latitude: 30, longitude: 40 };
let latest: ReturnType<typeof useHomeCoordinates>;
let tree: ReactTestRenderer;
let transition: (state: string) => void;
function Home() { latest = useHomeCoordinates(); return null; }

beforeEach(() => {
  jest.useFakeTimers();
  read.mockReset();
  (AppState.addEventListener as jest.Mock).mockImplementation((_event, callback) => {
    transition = callback;
    return { remove: jest.fn() };
  });
});
afterEach(async () => { await act(async () => tree.unmount()); jest.useRealTimers(); });

it('expires a fix at its native timestamp while waiting for the next reading', async () => {
  read.mockResolvedValueOnce({ ...point, timestamp: Date.now() - 10_000 })
    .mockImplementationOnce(() => new Promise(() => {}));
  await act(async () => { tree = create(<Home />); });
  expect(latest).toEqual(point);
  await act(async () => jest.advanceTimersByTimeAsync(50_000));
  expect(read).toHaveBeenCalledTimes(2);
  expect(latest).toBeNull();
});

it('ignores a pending fix after backgrounding and takes a new one on resume', async () => {
  let finish!: (value: { latitude: number; longitude: number; timestamp: number }) => void;
  read.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await act(async () => { tree = create(<Home />); });
  await act(async () => transition('background'));
  await act(async () => finish({ ...point, timestamp: Date.now() }));
  await act(async () => jest.advanceTimersByTimeAsync(120_000));
  expect(latest).toBeNull();
  expect(read).toHaveBeenCalledTimes(1);
  read.mockResolvedValueOnce({ ...point, timestamp: Date.now() });
  await act(async () => transition('active'));
  expect(latest).toEqual(point);
});
