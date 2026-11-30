import { Linking, NativeModules, Platform } from 'react-native';
import { watchIncomingNavigation } from '../src/services/incomingNavigation';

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
