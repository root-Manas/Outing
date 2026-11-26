import { shareContent } from '../../services/shareContent';
import React, { useState } from 'react';
import { View, ScrollView, Text, Pressable, Modal, Linking } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { Header } from '../../components/Header';
import { Syne, Sans } from '../../components/Wordmark';
import { NeoBtn } from '../../components/NeoBtn';
import { sp } from '../../theme/tokens';
import { useActivityCatalog } from '../../services/activityService';
import { useAppStore, type Group } from '../../store/appStore';

export function GroupDetailsScreen({ navigation, route }: any) {
  const { t } = useTheme();
  const { groupId } = route.params || {};
  const getGroupById = useAppStore((s) => s.getGroupById);
  const getGroupMembers = useAppStore((s) => s.getGroupMembers);
  const joinGroup = useAppStore((s) => s.joinGroup);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const currentUserUid = useAppStore((s) => s.currentUserUid);

  const viewerUid = useAppStore(s => s.session?.user.id);
  const group = getGroupById(groupId) || (viewerUid && route.params.sharedFor === viewerUid ? route.params.sharedGroup as Group : undefined);
  const [membersVisible, setMembersVisible] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const activityCatalog = useActivityCatalog(group ? [group.activity] : []);
  const act = activityCatalog.find(item => item.id === group?.activity);
  const memberIds = group ? getGroupMembers(group.id) : [];
  // In a real app, this would fetch profiles from supabase
  const members = memberIds.map((id) => ({
    id,
    name: id === currentUserId ? 'You' : `Member ${id}`,
    avatar: id === currentUserId ? 'YOU' : 'U',
    sessions: 0,
  }));
  const joined = memberIds.includes(currentUserId);
  const openMemberProfile = (id: number) => {
    if (id === currentUserId && currentUserUid) {
      navigation.navigate('UserDetails', { userUid: currentUserUid, userId: currentUserId });
      return;
    }
    navigation.navigate('UserDetails', { userId: id });
  };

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
          <Pressable accessibilityRole="button" onPress={() => void shareContent('group', group.id, group.name)} style={{ padding: 12 }}>
            <Sans size={13} weight="700" color={t.accent}>Share group</Sans>
          </Pressable>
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
          {(() => {
            // Extract venue from nextMeet format: "Day · Time · Venue"
            const parts = group.nextMeet.split('·').map((s: string) => s.trim());
            const venue = parts.length >= 3 ? parts.slice(2).join(' · ') : group.nextMeet;
            const mapsQuery = encodeURIComponent(`${venue}, Pune`);
            return (
              <>
                <Sans size={14} color={t.textSub} style={{ marginBottom: 4 }}>{venue}</Sans>
                <Sans size={12} color={t.textDim} style={{ marginBottom: sp.md }}>{group.nextMeet}</Sans>
                <Pressable
                  onPress={() => {
                    const url = `https://www.google.com/maps/search/?api=1&query=${mapsQuery}`;
                    Linking.openURL(url).catch(() => {});
                  }}
                  style={{
                    backgroundColor: t.surfaceHigh,
                    borderWidth: 2,
                    borderColor: t.border,
                    paddingVertical: 14,
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  <Text style={{ fontSize: 18 }}>📍</Text>
                  <Syne size={13} style={{ color: t.text }}>Open in Maps</Syne>
                </Pressable>
              </>
            );
          })()}
        </View>

        <View style={{ padding: sp.lg }}>
          <Syne size={16} style={{ color: t.text, marginBottom: sp.md }}>Members ({group.members})</Syne>
          {members.slice(0, 5).map((m) => (
            <Pressable key={m!.id} onPress={() => openMemberProfile(m!.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 }}>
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
                <Pressable key={m!.id} onPress={() => openMemberProfile(m!.id)} style={{ marginBottom: 10, borderWidth: 1, borderColor: t.border, padding: 10, backgroundColor: t.surface }}>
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

