import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { ChatThreadScreen } from '../src/pages/chat/ChatThreadScreen.tsx';

jest.mock('react-native', () => ({
  View: 'View', FlatList: 'FlatList', Image: 'Image', TextInput: 'TextInput', Text: 'Text',
  Pressable: 'Pressable', Modal: 'Modal', Alert: {alert: jest.fn()}, Keyboard: {dismiss: jest.fn()},
  NativeModules: {OutingPostMedia: {prepare: async () => 'file:///prepared.jpg', discard: jest.fn()}},
  Platform: {OS: 'android'},
}));
jest.mock('react-native-safe-area-context', () => ({SafeAreaView:'SafeAreaView'}));
jest.mock('react-native-svg', () => ({__esModule: true, default: 'Svg', Path: 'Path'}));
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('../src/components/chat/ChatPhotoPreview.tsx', () => ({ChatPhotoPreview: 'ChatPhotoPreview'}));
jest.mock('../src/pages/chat/GroupChatDetails.tsx', () => ({GroupChatDetails: 'GroupChatDetails'}));
jest.mock('../src/components/PlaceLink.tsx', () => ({PlaceLink: 'PlaceLink'}));
jest.mock('../src/components/Wordmark.tsx', () => ({Sans: 'Sans', Syne: 'Syne'}));
jest.mock('../src/components/NeoBtn.tsx', () => ({NeoBtn: 'NeoBtn'}));
jest.mock('../src/components/chat/ChatComponents.tsx', () => ({ChatAvatar: 'ChatAvatar', MessageActionMenu: 'Menu'}));
jest.mock('../src/theme/ThemeContext.tsx', () => ({useTheme: () => ({t: {}})}));
jest.mock('../src/features/chat/threadPreferences.ts', () => ({threadPreferenceKey: () => '', useThreadPreferences: () => undefined}));
jest.mock('../src/features/media/mediaArea.ts', () => ({readMediaArea: () => new Promise(() => {})}));
jest.mock('../src/features/outings/locationService.ts', () => ({
  requestLocationPermissionOS: async () => 'granted', getResolvedCurrentLocation: async () => ({city: 'Surat', latitude: 21, longitude: 73}),
}));
jest.mock('react-native-image-picker', () => ({launchImageLibrary: async () => ({assets: [{uri:'content://photo'}]})}));
jest.mock('../src/features/chat/chatPhotoService.ts', () => ({
  chatPhotoSource: async () => ({uri:'https://photos.invalid/photo',headers:{ Authorization:'Bearer test' }}),
  validatePhoto: jest.fn(), resolvePhotoConversation: async (id: number) => id,
  uploadChatPhoto: (...args: unknown[]) => mockPhoto(...args),
}));
jest.mock('../src/store/appStore.ts', () => ({
  useAppStore: Object.assign((selector: (s: typeof mockState) => unknown) => selector(mockState), {getState: () => mockState}),
}));
const mockPhoto = jest.fn().mockResolvedValue({id:11,type:'image',name:'photo.jpg'});
const mockState = {
  session: {user:{id:'owner'}}, currentUserId: 1, canMessageUser: () => true,
  markConversationRead: jest.fn(), sendGroupMessage: jest.fn(() => 'sent'), sendDirectMessage: jest.fn(() => 'sent'),
  chatGroups:[{id:7,backendConversationId:90,name:'Walk',memberIds:[1],messages:[]}],
  directConversations:[{id:7,backendConversationId:80,userId:2,displayName:'Maya',messages:[]}],
};

describe.each(['direct','group'] as const)('%s attachment picker', type => {
  it.each(['photo','location'])('sends the selected %s to this thread', async kind => {
    let tree!:ReactTestRenderer;
    await act(async () => { tree = create(<ChatThreadScreen type={type} id={7} onBack={jest.fn()} />); });
    const press = (label:string) => act(async () => {
      const button = tree.root.findByProps({accessibilityLabel:label});
      expect(button.props.disabled).not.toBe(true);
      await button.props.onPress();
    });
    await press('Attachments');
    expect(tree.root.findAllByProps({accessibilityLabel:'Attach document'})).toHaveLength(0);
    await press('Attach ' + kind);
    expect(tree.root.findAllByProps({accessibilityLabel:'Attach ' + kind})).toHaveLength(0);
    await press('Send message');
    const send = type === 'group' ? mockState.sendGroupMessage : mockState.sendDirectMessage;
    if (kind === 'location') {
      expect(send).toHaveBeenCalledWith(7, 'Surat\nhttps://www.google.com/maps?q=21,73', undefined, expect.anything());
    } else {
      expect(mockPhoto).toHaveBeenCalledWith(type === 'group' ? 90 : 80, expect.anything());
      expect(send).toHaveBeenCalledWith(7, 'Photo', undefined,
        expect.objectContaining({attachments:[expect.objectContaining({type:'image'})]}));
    }
    await act(async () => { tree.unmount(); });
    jest.clearAllMocks();
  });
});

it('shows the photograph inline, keeps its place out of the bubble and closes the viewer with the cross', async () => {
  let tree!: ReactTestRenderer;
  let bubble!: ReactTestRenderer;
  await act(async () => { tree = create(<ChatThreadScreen type="direct" id={7} onBack={jest.fn()} />); });
  const item = {
    id: 51, fromUserId: 2, text: 'Photo', createdAt: Date.now(),
    attachments: [{id: 42, type: 'image', area: {latitude: 21, longitude: 73, label: 'Surat'}}],
  };
  const renderItem = tree.root.find(node => typeof node.props.renderItem === 'function').props.renderItem;
  await act(async () => { bubble = create(renderItem({item, index: 0})); });
  expect(bubble.root.findAllByProps({children:'Photo'})).toHaveLength(0);
  expect(bubble.root.findAllByType('PlaceLink' as any)).toHaveLength(0);
  await act(async () => { await bubble.root.findByProps({accessibilityLabel:'View photo'}).props.onPress(); });
  const image = tree.root.findByProps({accessibilityLabel:'Full size photo'});
  expect(image.props.source.headers.Authorization).toBe('Bearer test');
  const close = tree.root.findByProps({accessibilityLabel:'Close photo'});
  expect(close.props.style.height).toBeGreaterThanOrEqual(44);
  await act(async () => { close.props.onPress(); });
  expect(tree.root.findAllByProps({accessibilityLabel:'Full size photo'})).toHaveLength(0);
  await act(async () => { bubble.unmount(); tree.unmount(); });
});
