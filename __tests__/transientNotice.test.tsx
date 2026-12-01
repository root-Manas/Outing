import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { useTransientNotice } from '../src/hooks/useTransientNotice';

test('replacement notifications receive a full timeout and manual dismissal cancels the old timer', async () => {
  jest.useFakeTimers();
  let state!: ReturnType<typeof useTransientNotice>;
  let tree!: ReactTestRenderer;
  function Probe() {
    state = useTransientNotice(3200);
    return null;
  }
  try {
    await act(async () => { tree = create(<Probe />); });
    const push = state[1];
    act(() => push('first'));
    act(() => jest.advanceTimersByTime(3199));
    act(() => push('second'));
    act(() => jest.advanceTimersByTime(3199));
    expect(state).toEqual(['second',push]);
    act(() => jest.advanceTimersByTime(1));
    expect(state[0]).toBeNull();
    act(() => push('dismiss'));
    act(() => push(null));
    act(() => jest.advanceTimersByTime(3200));
    expect(state[0]).toBeNull();
    act(() => push('unmount'));
    const clear = jest.spyOn(global,'clearTimeout');
    await act(async () => tree.unmount());
    expect(clear).toHaveBeenCalled();
    clear.mockRestore();
  } finally { jest.useRealTimers(); }
});
