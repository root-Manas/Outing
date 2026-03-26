import React, { useMemo, useState } from 'react';
import { View, ScrollView, Text, Pressable, Modal } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { Header } from '../../components/Header';
import { Syne, Sans } from '../../components/Wordmark';
import { NeoBtn } from '../../components/NeoBtn';
import { sp } from '../../theme/tokens';
import { ACTIVITIES, PEOPLE } from '../../data/mock';
import { useAppStore } from '../../store/appStore';

export function GroupDetailsScreen({ navigation, route }: any) {
  const { t } = useTheme();
  const { groupId } = route.params || {};
  const getGroupById = useAppStore((s) => s.getGroupById);
  const getGroupMembers = useAppStore((s) => s.getGroupMembers);
  const joinGroup = useAppStore((s) => s.joinGroup);
  const currentUserId = useAppStore((s) => s.currentUserId);

  const group = getGroupById(groupId);
  const [membersVisible, setMembersVisible] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const act = useMemo(() => ACTIVITIES.find((a) => a.id === group?.activity), [group?.activity]);
  const memberIds = group ? getGroupMembers(group.id) : [];
  const members = memberIds.map((id) => PEOPLE.find((person) => person.id === id)).filter(Boolean);
  const joined = memberIds.includes(currentUserId);

  if (!group) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <Header back onBack={() => navigation.goBack()} title="Group Details" />
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: sp.lg }}>
          <Syne size={16} style={{ color: t.textDim, marginBottom: 6 }}>Group unavailable</Syne>
          <Sans size={13} color={t.textDim}>This group may no longer exist.</Sans>
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header back onBack={() => navigation.goBack()} title="Group Details" />

      <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
        <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border, alignItems: 'center', backgroundColor: t.surfaceHigh }}>
          <View style={{ width: 80, height: 80, backgroundColor: t.surface, borderWidth: 3, borderColor: t.border, alignItems: 'center', justifyContent: 'center', marginBottom: sp.md }}>
            <Text style={{ fontSize: 40 }}>{act?.emoji}</Text>
          </View>
          <Syne size={24} style={{ color: t.text, textAlign: 'center', marginBottom: 6 }}>{group.name}</Syne>
          <Sans size={14} color={t.textMute}>Organized by {group.host}</Sans>
        </View>

        <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border }}>
          <NeoBtn
            full
            small
            invert={joined}
            onPress={() => {
              const status = joinGroup(group.id);
              if (status === 'joined') setNotice('You are now part of this group.');
              if (status === 'already') setNotice('You are already a member.');
              if (status === 'blocked') setNotice('Unable to join this group.');
              setTimeout(() => setNotice(null), 2200);
            }}
          >
            {joined ? '✓ You are in' : 'Join Group'}
          </NeoBtn>
        </View>

        <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border }}>
          <Syne size={16} style={{ color: t.text, marginBottom: sp.md }}>Key Details</Syne>
          <View style={{ flexDirection: 'row', gap: sp.lg, marginBottom: 16 }}>
            <View style={{ flex: 1 }}>
              <Sans size={11} color={t.textDim} style={{ textTransform: 'uppercase', marginBottom: 4 }}>Activity</Sans>
              <Sans size={14} weight="600" color={t.text}>{act?.label}</Sans>
            </View>
            <View style={{ flex: 1 }}>
              <Sans size={11} color={t.textDim} style={{ textTransform: 'uppercase', marginBottom: 4 }}>Members</Sans>
              <Sans size={14} weight="600" color={t.text}>{group.members} total</Sans>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: sp.lg }}>
            <View style={{ flex: 1 }}>
              <Sans size={11} color={t.textDim} style={{ textTransform: 'uppercase', marginBottom: 4 }}>Next Meetup</Sans>
              <Sans size={14} weight="600" color={t.text}>{group.nextMeet}</Sans>
            </View>
            <View style={{ flex: 1 }}>
              <Sans size={11} color={t.textDim} style={{ textTransform: 'uppercase', marginBottom: 4 }}>Status</Sans>
              <Sans size={14} weight="600" color={t.text}>{group.open ? 'Open to Join' : 'Invite Only'}</Sans>
            </View>
          </View>
        </View>

        <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border }}>
          <Syne size={16} style={{ color: t.text, marginBottom: sp.sm }}>Outing Details</Syne>
          <Sans size={14} color={t.textSub} style={{ lineHeight: 22 }}>
            {group.outingDetails}
          </Sans>
        </View>

        <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border }}>
          <Syne size={16} style={{ color: t.text, marginBottom: sp.sm }}>Location</Syne>
          <Sans size={14} color={t.textSub} style={{ marginBottom: sp.md }}>{group.nextMeet}</Sans>
          <View style={{ height: 160, backgroundColor: t.surfaceHigh, borderWidth: 2, borderColor: t.border, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 40, marginBottom: 8 }}>🗺️</Text>
            <Sans size={12} weight="700" color={t.textMute} style={{ textTransform: 'uppercase', letterSpacing: 1.1 }}>Map Preview</Sans>
          </View>
        </View>

        <View style={{ padding: sp.lg }}>
          <Syne size={16} style={{ color: t.text, marginBottom: sp.md }}>Members ({group.members})</Syne>
          {members.slice(0, 5).map((m) => (
            <Pressable key={m!.id} onPress={() => navigation.navigate('UserDetails', { userId: m!.id })} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.surfaceHigh, borderWidth: 1, borderColor: t.border, alignItems: 'center', justifyContent: 'center' }}>
                <Text>{m!.avatar}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Syne size={15} style={{ color: t.text }}>{m!.name}</Syne>
                <Sans size={12} color={t.textMute}>{m!.sessions} sessions played</Sans>
              </View>
            </Pressable>
          ))}
          <Pressable onPress={() => setMembersVisible(true)} style={{ paddingVertical: sp.sm, alignItems: 'center' }}>
            <Sans size={14} weight="600" color={t.accent}>View All Members</Sans>
          </Pressable>
        </View>
      </ScrollView>

      <Modal visible={membersVisible} transparent animationType="fade" onRequestClose={() => setMembersVisible(false)}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'center', padding: sp.lg }}>
          <View style={{ backgroundColor: t.bg, borderWidth: 2, borderColor: t.border, maxHeight: '80%' }}>
            <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Syne size={16} style={{ color: t.text }}>All Members</Syne>
              <Pressable onPress={() => setMembersVisible(false)}>
                <Sans size={12} weight="700" color={t.textDim}>Close</Sans>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={{ padding: sp.lg }}>
              {members.map((m) => (
                <Pressable key={m!.id} onPress={() => navigation.navigate('UserDetails', { userId: m!.id })} style={{ marginBottom: 10, borderWidth: 1, borderColor: t.border, padding: 10, backgroundColor: t.surface }}>
                  <Syne size={13} style={{ color: t.text, marginBottom: 3 }}>{m!.name}</Syne>
                  <Sans size={12} color={t.textDim}>{m!.sessions} sessions played</Sans>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {notice ? (
        <View style={{ position: 'absolute', left: sp.lg, right: sp.lg, bottom: 90, backgroundColor: t.text, borderWidth: 2, borderColor: t.text, padding: 12 }}>
          <Sans size={12} color={t.bg}>{notice}</Sans>
        </View>
      ) : null}
    </View>
  );
}
