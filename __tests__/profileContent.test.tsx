import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { FlatList } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { ProfileContent } from '../src/components/profile/ProfileContent';
import { profilePage, type ProfileItem } from '../src/features/profile/profileContent';

jest.mock('@react-navigation/native', () => ({useIsFocused: jest.fn()}));
jest.mock('react-native', () => ({FlatList:'FlatList', Pressable:'Pressable', View:'View', ActivityIndicator:'Spinner'}));
jest.mock('../src/components/Wordmark.tsx', () => ({Sans:'Sans', Syne:'Syne'}));
jest.mock('../src/components/Header.tsx', () => ({Header:'Header'}));
jest.mock('../src/components/feed/FeedVideo.tsx', () => ({FeedVideo:'FeedVideo'}));
jest.mock('../src/theme/ThemeContext.tsx', () => ({useTheme:() => ({t:{}})}));
jest.mock('../src/features/profile/profileContent.ts', () => ({profilePage:jest.fn()}));

const props = {viewer:'visitor', owner:'member', header:null, visitorSummary:null, onPost:jest.fn(), onOuting:jest.fn(), onPerson:jest.fn()};
const page = (start: number): ProfileItem[] => Array.from({length:20}, (_,i) => ({
  kind:'post', id:start+i, stamp:'2026-01-01', text:'', media:'', video:false, likes:0, comments:0,
}));

it('revalidates only the first visitor page on refocus and paginates from its new cursor', async () => {
  (useIsFocused as jest.Mock).mockReturnValue(true);
  const fetch = profilePage as jest.MockedFunction<typeof profilePage>;
  fetch.mockResolvedValueOnce(page(1)).mockResolvedValueOnce(page(21));
  let renderer!: ReactTestRenderer;
  await act(async () => { renderer=create(<ProfileContent {...props}/>); });
  const list = () => renderer.root.findByType(FlatList).props;
  await act(async () => { list().onEndReached(); });
  expect(list().data).toHaveLength(40);

  (useIsFocused as jest.Mock).mockReturnValue(false);
  await act(async () => { renderer.update(<ProfileContent {...props}/>); });
  expect(list().data).toEqual([]);
  let resolvePage!: (result:ProfileItem[])=>void;
  fetch.mockImplementationOnce(() => new Promise(resolve => { resolvePage=resolve; }));
  (useIsFocused as jest.Mock).mockReturnValue(true);
  await act(async () => { renderer.update(<ProfileContent {...props}/>); });
  expect(list().data).toEqual([]);
  expect(list().ListHeaderComponent).toBeTruthy();

  const refreshed = page(51);
  await act(async () => { resolvePage(refreshed); });
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(list().data).toEqual(refreshed);
  fetch.mockResolvedValueOnce([]);
  await act(async () => { list().onEndReached(); });
  expect(fetch).toHaveBeenLastCalledWith('member', 'Posts', refreshed[19]);
  await act(async () => { renderer.unmount(); });
});
