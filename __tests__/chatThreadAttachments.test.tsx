import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { ChatThreadScreen } from '../src/screens/chat/ChatThreadScreen';

jest.mock('react-native', () => ({
  View: 'View', FlatList: 'FlatList', Image: 'Image', TextInput: 'TextInput', Text: 'Text',
  Pressable: 'Pressable', Modal: 'Modal', Alert: {alert: jest.fn()}, Keyboard: {dismiss: jest.fn()},
  NativeModules: {OutingPostMedia: {prepare: async () => 'file:///prepared.jpg', discard: jest.fn()}},
  Platform: {OS: 'android'},
}));
jest.mock('react-native-svg', () => ({__esModule: true, default: 'Svg', Path: 'Path'}));
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('../src/components/PlaceLink', () => ({PlaceLink: 'PlaceLink'}));
jest.mock('../src/components/Wordmark', () => ({Sans: 'Sans', Syne: 'Syne'}));
jest.mock('../src/components/NeoBtn', () => ({NeoBtn: 'NeoBtn'}));
jest.mock('../src/components/ChatComponents', () => ({ChatAvatar: 'ChatAvatar', MessageActionMenu: 'Menu'}));
jest.mock('../src/theme/ThemeContext', () => ({useTheme: () => ({t: {}})}));
jest.mock('../src/screens/chat/threadPreferences', () => ({threadPreferenceKey: () => '', useThreadPreferences: () => undefined}));
jest.mock('../src/services/mediaArea', () => ({readMediaArea: () => new Promise(() => {})}));
jest.mock('../src/services/locationService', () => ({
  requestLocationPermissionOS: async () => 'granted', getResolvedCurrentLocation: async () => ({city: 'Surat', latitude: 21, longitude: 73}),
}));
jest.mock('react-native-image-picker', () => ({launchImageLibrary: async () => ({assets: [{uri:'content://photo'}]})}));
jest.mock('../src/services/chatPhotoService', () => ({
  validatePhoto: jest.fn(), resolvePhotoConversation: async (id: number) => id,
  uploadChatPhoto: (...args: unknown[]) => mockPhoto(...args),
}));
jest.mock('../src/services/chatDocumentService', () => ({
  pickChatDocument: async () => ({name: 'map.pdf',base64:'YQ=='}),
  uploadChatDocument: (...args: unknown[]) => mockFile(...args),
}));
jest.mock('../src/store/appStore', () => ({
  useAppStore: Object.assign((selector: (s: typeof mockState) => unknown) => selector(mockState), {getState: () => mockState}),
}));
const mockPhoto = jest.fn().mockResolvedValue({id:11,type:'image',name:'photo.jpg'});
const mockFile = jest.fn().mockResolvedValue({id:12,type:'file',name:'map.pdf'});
const mockState = {
  session: {user:{id:'owner'}}, currentUserId: 1, canMessageUser: () => true,
  markConversationRead: jest.fn(), sendGroupMessage: jest.fn(() => 'sent'), sendDirectMessage: jest.fn(() => 'sent'),
  chatGroups:[{id:7,backendConversationId:90,name:'Walk',memberIds:[1],messages:[]}],
  directConversations:[{id:7,backendConversationId:80,userId:2,displayName:'Maya',messages:[]}],
};

describe.each(['direct','group'] as const)('%s attachment picker', type => {
  it.each(['photo','document','location'])('sends the selected %s to this thread', async kind => {
    let tree!:ReactTestRenderer;
    await act(async () => { tree = create(<ChatThreadScreen type={type} id={7} onBack={jest.fn()} />); });
    const press = (label:string) => act(async () => {
      const button = tree.root.findByProps({accessibilityLabel:label});
      expect(button.props.disabled).not.toBe(true);
      await button.props.onPress();
    });
    await press('Attachments');
    await press('Attach ' + kind);
    expect(tree.root.findAllByProps({accessibilityLabel:'Attach ' + kind})).toHaveLength(0);
    await press('Send message');
    const send = type === 'group' ? mockState.sendGroupMessage : mockState.sendDirectMessage;
    if (kind === 'location') {
      expect(send).toHaveBeenCalledWith(7, 'Surat\nhttps://www.google.com/maps?q=21,73', undefined, expect.anything());
    } else {
      expect(kind === 'photo' ? mockPhoto : mockFile).toHaveBeenCalledWith(type === 'group' ? 90 : 80, expect.anything());
      expect(send).toHaveBeenCalledWith(7, kind === 'photo' ? 'Photo' : 'Document', undefined,
        expect.objectContaining({attachments:[expect.objectContaining({type:kind === 'photo' ? 'image' : 'file'})]}));
    }
    await act(async () => { tree.unmount(); });
    jest.clearAllMocks();
  });
});
