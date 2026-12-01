import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { FlatList } from 'react-native';
import { ChatListScreen } from '../src/pages/chat/ChatListScreen.tsx';

jest.mock('react-native', () => ({ View:'View', Text:'Text', ScrollView:'ScrollView', FlatList:'FlatList', TextInput:'TextInput', Pressable:'Pressable', RefreshControl:'RefreshControl' }));
jest.mock('../src/theme/ThemeContext.tsx', () => ({useTheme: () => ({t:{}})}));
jest.mock('../src/components/Header.tsx', () => ({Header:'Header'}));
jest.mock('../src/components/Wordmark.tsx', () => ({Sans:'Sans',Syne:'Syne'}));
jest.mock('../src/components/chat/ChatComponents.tsx', () => ({ThreadRow:'ThreadRow',ChatAvatar:'ChatAvatar'}));
jest.mock('../src/features/chat/threadPreferences.ts', () => ({useThreadPreferences: () => ({}),threadPreferenceKey: (_account:string, type:string,id:number) => type+id}));
jest.mock('../src/store/appStore.ts', () => ({useAppStore: (selector: (s: typeof mockState) => unknown) => selector(mockState), stableUserIdFromUuid: () => 2}));

const mockState = {
  currentUserId:1,session:{user:{id:'owner'}},incomingRequests:[],
  directConversations:[{id:12,userId:2,displayName:'Maya',updatedAt:2,messages:[]}],
  chatGroups:[{id:12,name:'Hiking',memberIds:[1,2],memberNames:{2:'Maya'},updatedAt:3,messages:[{fromUserId:1,text:'Hi'}]},{id:13,name:'Another group',memberIds:[2],updatedAt:4,messages:[]}],
  syncChatData: jest.fn(),
};
it('combines visible groups and direct threads, preserves their types and refreshes chat only',async () => {
  const open = jest.fn();
  let tree!:ReactTestRenderer;
  await act(async () => {tree=create(<ChatListScreen navigation={{}} onOpenThread={open} />);});
  const props = tree.root.findByType(FlatList).props;
  expect(props.data.map((row:{name:string}) => row.name)).toEqual(['Hiking','Maya']);
  expect(props.data[0].preview).toBe('You: Hi');
  expect(props.data.map(props.keyExtractor)).toEqual(['group-12','direct-12']);
  props.renderItem({item:props.data[0]}).props.onPress();
  expect(open).toHaveBeenCalledWith('group',12);
  await act(async () => {await props.onRefresh();});
  expect(mockState.syncChatData).toHaveBeenCalledWith({force:true});
  await act(async () => {tree.unmount();});
});

it('uses the sender display name in the last group message', async () => {
  const last = mockState.chatGroups[0].messages[0];
  last.fromUserId = 2;
  let tree!: ReactTestRenderer;
  try {
    await act(async () => { tree = create(<ChatListScreen navigation={{}} onOpenThread={jest.fn()} />); });
    expect(tree.root.findByType(FlatList).props.data[0].preview).toBe('Maya: Hi');
  } finally {
    last.fromUserId = 1;
    if (tree) await act(async () => { tree.unmount(); });
  }
});
