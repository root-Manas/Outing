import React, { useEffect, useRef, useState } from 'react';
import { Image, Modal, NativeModules, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { launchImageLibrary, type Asset } from 'react-native-image-picker';
import { useNavigation } from '@react-navigation/native';
import { ChatAvatar } from '../../components/chat/ChatComponents.tsx';
import { Header } from '../../components/Header.tsx';
import { Sans, Syne } from '../../components/Wordmark.tsx';
import { discardChatPhoto, uploadChatPhoto, validatePhoto } from '../../features/chat/chatPhotoService.ts';
import { supabase } from '../../lib/supabaseClient.ts';
import { type ChatGroupThread, stableUserIdFromUuid, useAppStore } from '../../store/appStore.ts';
import { initials as toInitials } from '../../lib/format';
import { useTheme } from '../../theme/ThemeContext.tsx';

export function GroupChatDetails({ group, onClose }: { group: ChatGroupThread; onClose: () => void }) {
  const { t } = useTheme();
  const navigation = useNavigation<any>();
  const account = useAppStore(state => state.session?.user?.id);
  const currentUserId = useAppStore(state => state.currentUserId);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(group.name);
  const [description, setDescription] = useState(group.description || '');
  const [photo, setPhoto] = useState<Asset>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const conversationId = group.backendConversationId;
  const isOwner = !!account && account === group.hostUid && !!conversationId;
  const host = group.hostUid === account ? currentUserId : group.hostUid ? stableUserIdFromUuid(group.hostUid) : undefined;
  const memberUidByNum = new Map<number, string>();
  for (const uid of group.memberUserUids || []) {
    memberUidByNum.set(stableUserIdFromUuid(uid), uid);
  }
  const openMemberProfile = (memberId: number) => {
    const uid = memberId === currentUserId ? account : memberUidByNum.get(memberId);
    onClose();
    navigation.navigate('UserDetails', uid ? { userUid: uid } : { userId: memberId });
  };
  const initials = toInitials(group.name);
  const fieldStyle = { borderRadius: 14, backgroundColor: t.surfaceHigh, padding: 14, color: t.text };
  const close = () => {
    if (saving.current) return;
    if (editing) { setEditing(false); setPhoto(undefined); setNotice(''); }
    else onClose();
  };
  const pick = async () => {
    try {
      const result = await launchImageLibrary({ mediaType: 'photo', selectionLimit: 1, maxWidth: 384, maxHeight: 384, quality: 0.8, assetRepresentationMode: 'compatible' });
      if (result.didCancel) return;
      const asset = result.assets?.[0];
      if (!asset?.uri) throw new Error('Could not select this photo.');
      if (!mounted.current) return;
      setPhoto(asset);
      setNotice('');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not select this photo.'); }
  };
  const save = async () => {
    if (!isOwner || !conversationId || saving.current || !name.trim()) return;
    saving.current = true;
    setBusy(true);
    setNotice('');
    let id: number | undefined;
    try {
      if (photo?.uri) {
        const uri: string = await NativeModules.OutingPostMedia.prepare(photo.uri, 'image', 'Original');
        try {
          if (!mounted.current || useAppStore.getState().session?.user?.id !== account) return;
          const prepared = { uri, type: 'image/jpeg', fileName: 'group.jpg' };
          validatePhoto(prepared);
          id = (await uploadChatPhoto(conversationId, prepared)).id;
        } finally { NativeModules.OutingPostMedia.discard(uri); }
      }
      if (useAppStore.getState().session?.user?.id !== account) return;
      const { error } = await supabase.rpc('edit_my_chat_group_v1', {
        p_conversation_id: conversationId, p_name: name.trim(), p_description: description.trim(), p_photo_id: id ?? null,
      });
      if (error) {
        if (id && (error.code === '42501' || error.code === '22023')) await discardChatPhoto(conversationId, id).catch(() => {});
        throw new Error(error.code === '42501' ? 'Only the group owner can edit this group.' : 'Could not save group changes. Try again.');
      }
      if (useAppStore.getState().session?.user?.id !== account) return;
      useAppStore.setState(state => ({
        chatGroups: state.chatGroups.map(thread => thread.backendConversationId === conversationId
          ? { ...thread, name: name.trim(), description: description.trim(), photoId: id ?? thread.photoId } : thread),
      }));
      setEditing(false);
      setPhoto(undefined);
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not save group changes.'); }
    finally { saving.current = false; setBusy(false); }
  };
  return (
    <Modal visible presentationStyle="fullScreen" statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={close}>
      <SafeAreaProvider style={{ backgroundColor: t.bg }}>
        <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: t.bg }}>
        <Header title={editing ? 'Edit group' : 'Group details'} back onBack={close} showNotification={false}
          right={isOwner && <Pressable accessibilityRole="button" accessibilityLabel={editing ? 'Save changes' : 'Edit group'}
            disabled={editing && (!name.trim() || busy)}
            onPress={editing ? save : () => { setName(group.name); setDescription(group.description || ''); setEditing(true); }}
            style={{ minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' }}>
            <Sans size={14} weight="700" color={editing && (!name.trim() || busy) ? t.textMute : t.accent}>{editing ? (busy ? 'Saving…' : 'Save') : 'Edit'}</Sans>
          </Pressable>} />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 16 }}>
          <View style={{ alignItems: 'center', gap: 10 }}>
            {editing && photo?.uri ? <Image source={{ uri: photo.uri }} style={{ width: 82, height: 82, borderRadius: 41 }} />
              : <ChatAvatar initials={initials} photoId={group.photoId} conversationId={conversationId} size={82} t={t} />}
            {editing ? <Pressable accessibilityRole="button" accessibilityLabel="Change group photo" disabled={busy} onPress={pick} style={{ padding: 10 }}>
              <Sans weight="700" color={t.accent}>Change group photo</Sans></Pressable>
              : <Syne size={24} style={{ color: t.text }}>{group.name}</Syne>}
          </View>
          {editing ? <>
            <Sans weight="600">Group name</Sans>
            <TextInput value={name} onChangeText={setName} maxLength={60} editable={!busy} accessibilityLabel="Group name" style={fieldStyle} />
            <Sans weight="600">Description</Sans>
            <TextInput value={description} onChangeText={setDescription} maxLength={500} editable={!busy} multiline accessibilityLabel="Group description" style={fieldStyle} />
          </> : <>
            {group.description ? <Sans color={t.textSub}>{group.description}</Sans> : null}
            <Syne size={17} style={{ color: t.text }}>Members ({group.memberIds.length})</Syne>
            {group.memberIds.map(id => {
              const memberName = id === currentUserId ? 'You' : group.memberNames?.[id] || 'Member';
              return (
                <Pressable
                  key={id}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${memberName} profile`}
                  onPress={() => openMemberProfile(id)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    minHeight: 54,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 12,
                    borderWidth: 2,
                    borderBottomWidth: 3.5,
                    borderColor: t.borderHi,
                    backgroundColor: t.surface,
                  }}
                >
                  <ChatAvatar initials={(group.memberNames?.[id] || 'M').slice(0, 1).toUpperCase()} size={36} t={t} />
                  <View style={{ flex: 1 }}>
                    <Sans weight="700" color={t.text}>{memberName}</Sans>
                    {id === host ? <Sans size={11} color={t.textMute}>Owner</Sans> : null}
                  </View>
                  <View
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 8,
                      borderWidth: 2,
                      borderBottomWidth: 3,
                      borderColor: t.borderHi,
                      backgroundColor: t.invBg,
                    }}
                  >
                    <Sans size={11} weight="700" color={t.inv}>Profile</Sans>
                  </View>
                </Pressable>
              );
            })}
          </>}
          {notice ? <Sans color={t.danger}>{notice}</Sans> : null}
        </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}
