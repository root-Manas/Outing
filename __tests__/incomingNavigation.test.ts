import { Linking, NativeModules, Platform } from 'react-native';
import { watchIncomingNavigation } from '../src/features/notifications/incomingNavigation.ts';

jest.mock('react-native', () => ({
  Linking: { addEventListener: jest.fn(), getInitialURL: jest.fn() },
  NativeModules: { OutingPush: { consumeNotificationOpen: jest.fn() } },
  Platform: { OS: 'android' },
}));

const initial = Linking.getInitialURL as jest.Mock;
const listen = Linking.addEventListener as jest.Mock;
const consume = NativeModules.OutingPush.consumeNotificationOpen as jest.Mock;
const receive = jest.fn();
const remove = jest.fn();

beforeEach(() => {
  jest.resetAllMocks();
  listen.mockReturnValue({ remove });
  initial.mockResolvedValue(null);
  consume.mockResolvedValue(false);
  Object.defineProperty(Platform, 'OS', {value: 'android', configurable: true});
});

test('consumes an Android tray tap on cold launch', async () => {
  initial.mockResolvedValue('outing://notifications');
  watchIncomingNavigation(receive);
  await Promise.resolve();
  expect(receive).toHaveBeenCalledWith({kind:'inbox'});
});

test('a warm tap takes precedence over an unresolved initial URL', async () => {
  let finish!: (url: string) => void;
  initial.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  watchIncomingNavigation(receive);
  listen.mock.calls[0][1]({url:'outing://notifications'});
  finish('outing://share/post/12');
  await Promise.resolve();
  expect(receive.mock.calls).toEqual([[{kind:'inbox'}]]);
});

test('an Apple tap that arrived before the JS listener is consumed once', async () => {
  Object.defineProperty(Platform, 'OS', {value:'ios'});
  consume.mockResolvedValueOnce(true);
  const stop = watchIncomingNavigation(receive);
  await Promise.resolve();
  expect(receive.mock.calls).toEqual([[{kind:'inbox'}]]);
  stop();
  expect(remove).toHaveBeenCalledTimes(1);
});

test('a live Apple tap wins if a pending native read overlaps it', async () => {
  Object.defineProperty(Platform, 'OS', {value:'ios'});
  consume.mockResolvedValueOnce(true);
  watchIncomingNavigation(receive);
  listen.mock.calls[0][1]({url:'outing://notifications'});
  await Promise.resolve();
  expect(receive.mock.calls).toEqual([[{kind:'inbox'}]]);
});

test.each(['android','ios'])('opens the specific recipient notification on a warm %s tap', async platform => {
  Object.defineProperty(Platform, 'OS', { value: platform });
  watchIncomingNavigation(receive);
  listen.mock.calls[0][1]({ url: 'outing://notifications/42' });
  await Promise.resolve();
  expect(receive.mock.calls).toEqual([[{ kind: 'inbox', id: '42' }]]);
});

test.each(['0','999999999999999999999999','9223372036854775808','-1','1?profile=other'])('invalid notification path %s opens inbox', async suffix => {
  initial.mockResolvedValue('outing://notifications/' + suffix);
  watchIncomingNavigation(receive);
  await Promise.resolve();
  expect(receive).toHaveBeenCalledWith({ kind: 'inbox' });
});

test('cold Apple notification preserves its id before Linking starts', async () => {
  Object.defineProperty(Platform, 'OS', { value: 'ios' });
  consume.mockResolvedValueOnce('outing://notifications/52');
  watchIncomingNavigation(receive);
  await Promise.resolve();
  expect(receive).toHaveBeenCalledWith({ kind: 'inbox', id: '52' });
});

test('cold Android launch preserves the notification id', async () => {
  initial.mockResolvedValue('outing://notifications/53');
  watchIncomingNavigation(receive);
  await Promise.resolve();
  expect(receive).toHaveBeenCalledWith({ kind: 'inbox', id: '53' });
});

test('carries the largest PostgreSQL bigint without rounding', async () => {
  initial.mockResolvedValue('outing://notifications/9223372036854775807');
  watchIncomingNavigation(receive);
  await Promise.resolve();
  expect(receive).toHaveBeenCalledWith({kind:'inbox',id:'9223372036854775807'});
});
