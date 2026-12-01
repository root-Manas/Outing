import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { GroupChatDetails } from '../src/pages/chat/GroupChatDetails.tsx';
import type { ChatGroupThread } from '../src/store/appStore.ts';

jest.mock('react-native', () => ({ View:'View', TextInput:'TextInput', Image:'Image', Modal:'Modal', ScrollView:'ScrollView', Pressable:'Pressable', NativeModules:{OutingPostMedia:{prepare:(...args: unknown[])=>mockPrepare(...args), discard:(uri:string)=>mockDiscard(uri)}} }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView:'SafeAreaView' }));
jest.mock('react-native-image-picker', () => ({ launchImageLibrary: async () => ({assets:[{uri:'content://input.heic',type:'image/heic'}]}) }));
jest.mock('../src/components/chat/ChatComponents.tsx', () => ({ ChatAvatar:'ChatAvatar' }));
jest.mock('../src/components/Header.tsx', () => ({ Header: ({right}: {right: React.ReactNode}) => right || null }));
jest.mock('../src/components/NeoBtn.tsx', () => ({ NeoBtn:'NeoBtn' }));
jest.mock('../src/components/Wordmark.tsx', () => ({ Sans:'Sans', Syne:'Syne' }));
jest.mock('../src/theme/ThemeContext.tsx', () => ({ useTheme: () => ({ t:{} }) }));
jest.mock('../src/features/chat/chatPhotoService.ts', () => ({ validatePhoto:jest.fn(), uploadChatPhoto:(...args: unknown[])=>mockUpload(...args) }));
jest.mock('../src/lib/supabaseClient.ts', () => ({ supabase: { rpc: (...args: unknown[]) => mockRpc(...args) } }));
jest.mock('../src/store/appStore.ts', () => ({
  stableUserIdFromUuid: () => 3,
  useAppStore: Object.assign((select: (s: typeof mockAccount) => unknown) => select(mockAccount), {
    getState: () => mockAccount, setState: (update: unknown) => mockUpdate(update),
  }),
}));

const mockAccount = { session: { user: { id:'owner' } }, currentUserId:2 };
const mockRpc = jest.fn().mockResolvedValue({ error:null });
const mockUpdate = jest.fn();
const mockPrepare = jest.fn().mockResolvedValue('file:///group.jpg');
const mockDiscard = jest.fn();
const mockUpload = jest.fn().mockResolvedValue({ id:123 });
const group: ChatGroupThread = { id:5, name:'Runners', hostUid:'owner', backendConversationId:17, memberIds:[2,3], memberNames:{3:'Maya'}, updatedAt:0, createdBy:2, messages:[] };

it('shows the roster read-only to members',async () => {
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<GroupChatDetails group={{...group,hostUid:'different'}} onClose={jest.fn()} />); });
  expect(tree.root.findAllByProps({accessibilityLabel:'Edit group'})).toHaveLength(0);
  expect(tree.root.findAll(node => node.props.children === 'Maya').length).toBeGreaterThan(0);
  await act(async () => { tree.unmount(); });
});

it('saves a trimmed group name through the owner RPC and stays in the current thread',async () => {
  let tree!: ReactTestRenderer;
  const close = jest.fn();
  await act(async () => { tree = create(<GroupChatDetails group={group} onClose={close} />); });
  await act(async () => tree.root.findByProps({ accessibilityLabel:'Edit group' }).props.onPress());
  await act(async () => tree.root.findByProps({ accessibilityLabel:'Group name' }).props.onChangeText(' Hiking crew '));
  await act(async () => tree.root.findByProps({ accessibilityLabel:'Save changes' }).props.onPress());
  expect(mockRpc).toHaveBeenCalledWith('edit_my_chat_group_v1',{ p_conversation_id:17,p_name:'Hiking crew',p_description:'',p_photo_id:null });
  expect(mockUpdate).toHaveBeenCalledTimes(1);
  expect(close).not.toHaveBeenCalled();
  await act(async () => { tree.unmount(); });
});

it('prepares a group photo as JPEG and deletes the temporary file after upload', async () => {
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<GroupChatDetails group={group} onClose={jest.fn()} />); });
  await act(async () => tree.root.findByProps({ accessibilityLabel:'Edit group' }).props.onPress());
  const picker = tree.root.findByProps({accessibilityLabel:'Change group photo'});
  await act(async () => picker.props.onPress());
  await act(async () => tree.root.findByProps({ accessibilityLabel:'Save changes' }).props.onPress());
  expect(mockPrepare).toHaveBeenCalledWith('content://input.heic','image','Original');
  expect(mockUpload).toHaveBeenCalledWith(17,{ uri:'file:///group.jpg',type:'image/jpeg',fileName:'group.jpg' });
  expect(mockDiscard).toHaveBeenCalledWith('file:///group.jpg');
  expect(mockRpc).toHaveBeenCalledWith('edit_my_chat_group_v1', expect.objectContaining({ p_photo_id:123 }));
  await act(async () => { tree.unmount(); });
});
