import { navigateToChatThread } from '../src/navigation/routeHelpers';

test('opens a profile conversation above the current page so back returns to the profile', () => {
  const navigate = jest.fn();
  const userUid = '9ef2f7b1-d8b6-45d6-b921-cb04f487fabc';
  expect(navigateToChatThread({ navigate }, userUid)).toBe(true);
  expect(navigate).toHaveBeenCalledWith('ChatThread', { userUid });
  expect(navigateToChatThread({ navigate }, 'invalid')).toBe(false);
  expect(navigate).toHaveBeenCalledTimes(1);
});
