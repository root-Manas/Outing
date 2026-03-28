import React, { useMemo, useState } from 'react';
import { View, ScrollView, Text, Pressable, TextInput, Modal } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { Header } from '../../components/Header';
import { Syne, Sans } from '../../components/Wordmark';
import { NeoBtn } from '../../components/NeoBtn';
import { ActTag } from '../../components/Tags';
import { sp } from '../../theme/tokens';

import { CustomPrompt } from '../../components/CustomPrompt';
import { useAppStore } from '../../store/appStore';
import { navigateToChatThread } from '../../navigation/routeHelpers';

export function UserDetailsScreen({ navigation, route }: any) {
  const { t } = useTheme();
  const { userId } = route.params || {};
  const profile = useAppStore((s) => s.profile);
  const currentUserId = useAppStore((s) => s.currentUserId);

  // In a real app we'd fetch this from Supabase. Provide fallback for now:
  const user = userId === currentUserId
    ? { id: currentUserId, name: profile.name || 'You', avatar: profile.initials || 'ME', activities: profile.activities || [], bio: profile.bio || 'This is you.', sessions: 0, skill: 'Intermediate', points: 0 }
    : { id: userId, name: `Member ${String(userId).slice(0, 4)}`, avatar: '👥', activities: ['running'], bio: 'Discovering the world of sports.', sessions: 0, skill: 'Beginner', points: 100 };

  const profileVisibility = useAppStore((s) => s.profileVisibility[user.id] || 'public');
  const canMessageUser = useAppStore((s) => s.canMessageUser);
  const requestChat = useAppStore((s) => s.requestChat);
  const sendNote = useAppStore((s) => s.sendNote);
  const getFollowState = useAppStore((s) => s.getFollowState);
  const followUser = useAppStore((s) => s.followUser);
  const isFriend = useAppStore((s) => s.isFriend);
  const blockUser = useAppStore((s) => s.blockUser);
  const muteUser = useAppStore((s) => s.muteUser);
  const reportUser = useAppStore((s) => s.reportUser);

  const followState = getFollowState(user.id);
  const canMessage = canMessageUser(user.id);
  const [noteVisible, setNoteVisible] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [prompt, setPrompt] = useState<{ visible: boolean; title: string; message: string }>({
    visible: false,
    title: '',
    message: '',
  });

  const relationshipLabel = useMemo(() => {
    if (isFriend(user.id)) return 'Friend';
    if (followState === 'following') return 'Following';
    if (followState === 'requested') return 'Follow Requested';
    return 'Not Connected';
  }, [followState, isFriend, user.id]);

  const onPrimaryAction = () => {
    if (canMessage) {
      navigateToChatThread(navigation, user.id);
      return;
    }
    const result = requestChat(user.id);
    if (result === 'requested') {
      setPrompt({
        visible: true,
        title: 'Chat request sent',
        message: `${user.name} will review your request to start a conversation.`,
      });
      return;
    }
    if (result === 'already') {
      setPrompt({
        visible: true,
        title: 'Request already pending',
        message: 'Your previous chat request is still pending review.',
      });
      return;
    }
    if (result === 'blocked') {
      setPrompt({
        visible: true,
        title: 'Cannot request chat',
        message: 'This user is blocked in your account safety controls.',
      });
      return;
    }
    if (result === 'self') {
      setPrompt({
        visible: true,
        title: 'No action',
        message: 'You cannot request chat with yourself.',
      });
      return;
    }
    navigateToChatThread(navigation, user.id);
  };

  const onSendNote = () => {
    const status = sendNote(user.id, noteText);
    if (status === 'sent') {
      setNoteVisible(false);
      setNoteText('');
      setPrompt({
        visible: true,
        title: 'Note sent',
        message: 'Your note was shared successfully.',
      });
      return;
    }
    if (status === 'already') {
      setNoteVisible(false);
      setPrompt({
        visible: true,
        title: 'Note already sent',
        message: 'A note to this user is already pending.',
      });
      return;
    }
    if (status === 'empty') {
      setPrompt({
        visible: true,
        title: 'Note is empty',
        message: 'Write a short note before sending.',
      });
      return;
    }
    if (status === 'blocked') {
      setPrompt({
        visible: true,
        title: 'Cannot send note',
        message: 'This user is blocked in your account safety controls.',
      });
      return;
    }
    if (status === 'self') {
      setPrompt({
        visible: true,
        title: 'No action',
        message: 'You cannot send a note to yourself.',
      });
      return;
    }
    setNoteVisible(false);
    setNoteText('');
    setPrompt({
      visible: true,
      title: 'Direct message available',
      message: 'This account is already open for direct messaging.',
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header
        back
        onBack={() => navigation.goBack()}
        title="Profile"
        right={
          <Pressable onPress={() => setMenuVisible(true)} style={{ padding: 8 }}>
            <Text style={{ fontSize: 16, color: t.text }}>⋯</Text>
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
        <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border, alignItems: 'center' }}>
          <View style={{ width: 90, height: 90, borderRadius: 45, backgroundColor: t.surfaceHigh, borderWidth: 3, borderColor: t.border, alignItems: 'center', justifyContent: 'center', marginBottom: sp.md, shadowColor: t.shadow, shadowOffset: { width: 2, height: 2 }, shadowOpacity: 1, shadowRadius: 0, elevation: 2 }}>
            <Syne size={32} style={{ color: t.text }}>{user.avatar}</Syne>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
            <Syne size={24} style={{ color: t.text }}>{user.name}</Syne>

          </View>
          <Sans size={14} color={t.textMute}>{user.sessions} sessions · {user.skill}</Sans>
          <View style={{ marginTop: 8, backgroundColor: profileVisibility === 'public' ? t.surface : t.text, paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderColor: profileVisibility === 'public' ? t.border : t.text }}>
            <Sans size={10} weight="700" color={profileVisibility === 'public' ? t.textSub : t.bg}>
              {profileVisibility === 'public' ? 'Public Account' : 'Private Account'}
            </Sans>
          </View>
        </View>

        <View style={{ flexDirection: 'row', paddingVertical: sp.md, borderBottomWidth: 1, borderBottomColor: t.border }}>
          <View style={{ flex: 1, alignItems: 'center', borderRightWidth: 1, borderRightColor: t.border }}>
            <Syne size={18} style={{ color: t.text, marginBottom: 2 }}>{user.sessions}</Syne>
            <Sans size={11} color={t.textDim} style={{ textTransform: 'uppercase' }}>Sessions</Sans>
          </View>
          <View style={{ flex: 1, alignItems: 'center', borderRightWidth: 1, borderRightColor: t.border }}>
            <Syne size={18} style={{ color: t.text, marginBottom: 2 }}>{user.points}</Syne>
            <Sans size={11} color={t.textDim} style={{ textTransform: 'uppercase' }}>Points</Sans>
          </View>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Syne size={18} style={{ color: t.text, marginBottom: 2 }}>{relationshipLabel}</Syne>
            <Sans size={11} color={t.textDim} style={{ textTransform: 'uppercase' }}>Connection</Sans>
          </View>
        </View>

        <View style={{ flexDirection: 'row', padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border, gap: sp.sm }}>
          <NeoBtn
            full
            small
            onPress={() => {
              const status = followUser(user.id);
              setPrompt({
                visible: true,
                title: status === 'requested' ? 'Follow request sent' : status === 'followed' ? 'Now following' : 'No change',
                message: status === 'already' ? 'Your relationship is already up to date.' : `Action completed for ${user.name}.`,
              });
            }}
            style={{ flex: 1 }}
          >
            {followState === 'following' ? 'Following' : followState === 'requested' ? 'Requested' : 'Follow'}
          </NeoBtn>
          <NeoBtn invert small onPress={onPrimaryAction} style={{ flex: 1 }}>
            {canMessage ? 'Message' : 'Request to Chat'}
          </NeoBtn>
        </View>

        {!canMessage ? (
          <View style={{ paddingHorizontal: sp.lg, paddingBottom: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border }}>
            <Pressable onPress={() => setNoteVisible(true)} style={{ borderWidth: 2, borderColor: t.border, backgroundColor: t.surface, paddingVertical: 11, alignItems: 'center' }}>
              <Sans size={12} weight="700" color={t.text}>Send a Note</Sans>
            </Pressable>
          </View>
        ) : null}

        <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border }}>
          <Syne size={16} style={{ color: t.text, marginBottom: sp.sm }}>About {user.name.split(' ')[0]}</Syne>
          <Sans size={14} color={t.textSub} style={{ lineHeight: 22 }}>{user.bio}</Sans>
        </View>

        <View style={{ padding: sp.lg }}>
          <Syne size={16} style={{ color: t.text, marginBottom: sp.sm }}>Activities</Syne>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {user.activities.map((activity) => <ActTag key={activity} id={activity} />)}
          </View>
        </View>
      </ScrollView>

      <Modal visible={noteVisible} transparent animationType="fade" onRequestClose={() => setNoteVisible(false)}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'center', padding: sp.lg }}>
          <View style={{ backgroundColor: t.bg, borderWidth: 2, borderColor: t.border }}>
            <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border }}>
              <Syne size={18} style={{ color: t.text, marginBottom: 8 }}>Send a Note</Syne>
              <Sans size={13} color={t.textSub}>Introduce yourself with a short note.</Sans>
            </View>
            <View style={{ padding: sp.lg }}>
              <TextInput
                value={noteText}
                onChangeText={setNoteText}
                multiline
                placeholder="Write your note..."
                placeholderTextColor={t.textDim}
                style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, minHeight: 100, textAlignVertical: 'top', padding: sp.md, color: t.text, fontFamily: 'DMSans_400Regular', marginBottom: sp.md }}
              />
              <View style={{ flexDirection: 'row', gap: sp.sm }}>
                <NeoBtn full small onPress={() => setNoteVisible(false)} style={{ flex: 1 }}>Cancel</NeoBtn>
                <NeoBtn full small invert onPress={onSendNote} style={{ flex: 1 }}>Send</NeoBtn>
              </View>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={menuVisible} transparent animationType="fade" onRequestClose={() => setMenuVisible(false)}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'flex-end' }}>
          <Pressable style={{ flex: 1 }} onPress={() => setMenuVisible(false)} />
          <View style={{ backgroundColor: t.bg, borderTopWidth: 2, borderTopColor: t.border, padding: sp.lg, gap: 8 }}>
            <Pressable
              onPress={() => {
                const status = muteUser(user.id);
                setMenuVisible(false);
                setPrompt({
                  visible: true,
                  title: status === 'already' ? 'Already muted' : 'User muted',
                  message: 'You will see fewer interruptions from this user.',
                });
              }}
              style={{ borderWidth: 2, borderColor: t.border, paddingVertical: 12, backgroundColor: t.surface, alignItems: 'center' }}
            >
              <Sans size={13} weight="700" color={t.text}>Mute</Sans>
            </Pressable>
            <Pressable
              onPress={() => {
                const status = blockUser(user.id);
                setMenuVisible(false);
                setPrompt({
                  visible: true,
                  title: status === 'already' ? 'Already blocked' : 'User blocked',
                  message: 'You can unblock this user later from your safety settings.',
                });
              }}
              style={{ borderWidth: 2, borderColor: t.border, paddingVertical: 12, backgroundColor: t.surface, alignItems: 'center' }}
            >
              <Sans size={13} weight="700" color={t.text}>Block</Sans>
            </Pressable>
            <Pressable
              onPress={() => {
                reportUser(user.id);
                setMenuVisible(false);
                setPrompt({
                  visible: true,
                  title: 'User reported',
                  message: 'The report has been sent for moderation review.',
                });
              }}
              style={{ borderWidth: 2, borderColor: t.danger, paddingVertical: 12, backgroundColor: t.surface, alignItems: 'center' }}
            >
              <Sans size={13} weight="700" color={t.danger}>Report</Sans>
            </Pressable>
            <Pressable onPress={() => setMenuVisible(false)} style={{ borderWidth: 2, borderColor: t.border, paddingVertical: 12, backgroundColor: t.surfaceHigh, alignItems: 'center' }}>
              <Sans size={13} weight="700" color={t.textDim}>Cancel</Sans>
            </Pressable>
          </View>
        </View>
      </Modal>

      <CustomPrompt
        visible={prompt.visible}
        title={prompt.title}
        message={prompt.message}
        primaryAction="Close"
        onPrimary={() => setPrompt((prev) => ({ ...prev, visible: false }))}
        onClose={() => setPrompt((prev) => ({ ...prev, visible: false }))}
      />
    </View>
  );
}

