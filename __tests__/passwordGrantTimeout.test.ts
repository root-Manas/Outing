import { createClient } from '@supabase/supabase-js';
import '../src/services/supabaseClient';

jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
jest.mock('react-native-url-polyfill/auto', () => ({}));
jest.mock('@react-native-async-storage/async-storage', () => ({}));

it('aborts a stalled password grant and lets a second attempt succeed', async () => {
  jest.useFakeTimers();
  const transport = jest.spyOn(global, 'fetch');
  try {
    const clientOptions = jest.mocked(createClient).mock.calls[0][2];
    const request = clientOptions?.global?.fetch ?? fetch;
    const url = 'https://example.test/auth/v1/token?grant_type=password';
    transport.mockImplementationOnce((_input, options) => new Promise((_resolve, reject) => {
      options?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
    }));
    const pending = request(url, { method: 'POST' });
    expect(transport.mock.calls[0][1]?.signal).toBeTruthy();
    await Promise.all([
      expect(pending).rejects.toThrow(/timed out/i),
      jest.advanceTimersByTimeAsync(20000),
    ]);

    const response = { ok: true } as Response;
    transport.mockResolvedValueOnce(response);
    await expect(request(url, { method: 'POST' })).resolves.toBe(response);
    expect(jest.getTimerCount()).toBe(0);
  } finally {
    transport.mockRestore();
    jest.useRealTimers();
  }
});
