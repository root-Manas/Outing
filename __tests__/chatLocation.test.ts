import { chatLocationParts, chatPreviewText } from '../src/features/chat/chatLocation.ts';

const link = 'https://www.google.com/maps?q=23.13,-72.48';

it('keeps the precise pin and shows a readable place in new chats and replies', () => {
  expect(chatLocationParts('Meet here\nAhmedabad\n' + link)).toEqual({
    label: 'Ahmedabad', caption: 'Meet here', latitude: 23.13, longitude: -72.48,
  });
  expect(chatPreviewText('Ahmedabad\n' + link)).toBe('Ahmedabad');
});

it('renders earlier shared coordinates with a location label and preserves ordinary text', () => {
  expect(chatPreviewText(link)).toBe('Shared location');
  expect(chatPreviewText('Meet here ' + link)).toBe('Meet here · Shared location');
  expect(chatLocationParts('https://www.google.com/maps?q=91,0')).toBeUndefined();
  expect(chatPreviewText('Hi')).toBe('Hi');
});
