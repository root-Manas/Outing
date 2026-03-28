import React, { useMemo, useState } from 'react';
import { View, ScrollView, TextInput, Pressable } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { Header } from '../components/Header';
import { Syne, Sans } from '../components/Wordmark';
import { NeoBtn } from '../components/NeoBtn';
import { sp } from '../theme/tokens';

import { CustomPrompt } from '../components/CustomPrompt';
import { CreateChatGroupResult, useAppStore } from '../store/appStore';

const createGroupNotice = (result: CreateChatGroupResult) => {
  if (result.status === 'member_required') return 'Add at least one member to create a group.';
  if (result.status === 'name_too_long') return 'Group name must be 60 characters or fewer.';
  return 'This session cannot create groups for another user.';
};

export function CreateChatGroupScreen({ navigation }: any) {
  const { t } = useTheme();
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const [promptVisible, setPromptVisible] = useState(false);
  const [createdGroupId, setCreatedGroupId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const createChatGroup = useAppStore((s) => s.createChatGroup);

  const pushNotice = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice(null), 2200);
  };

  const follows = useAppStore((s) => s.follows);

  const visiblePeople = useMemo(() => {
    const q = query.trim().toLowerCase();
    // Simulate a contact list based on follows
    const pool = follows.map((id) => ({
      id,
      name: `User ${id}`,
      avatar: '👤',
      activities: ['running', 'coffee'],
    }));
    
    if (!q) return pool;
    return pool.filter((p) => p.name.toLowerCase().includes(q));
  }, [follows, query]);

  const toggle = (id: number) => {
    setSelected((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  };

  const create = () => {
    const result = createChatGroup(name, selected);
    if (result.status !== 'created') {
      pushNotice(createGroupNotice(result));
      return;
    }
    setCreatedGroupId(result.groupId);
    setPromptVisible(true);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header back onBack={() => navigation.goBack()} title="Create Chat Group" />

      <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border, gap: 8 }}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Group name (optional)"
          placeholderTextColor={t.textDim}
          maxLength={60}
          style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, padding: sp.md, color: t.text, fontFamily: 'DMSans_500Medium' }}
        />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search members..."
          placeholderTextColor={t.textDim}
          style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, padding: sp.md, color: t.text, fontFamily: 'DMSans_500Medium' }}
        />
        <Sans size={11} color={t.textDim} style={{ textTransform: 'uppercase', letterSpacing: 1 }}>
          Members selected: {selected.length}
        </Sans>
      </View>

      <ScrollView contentContainerStyle={{ padding: sp.lg, paddingBottom: 110 }}>
        {visiblePeople.map((person) => {
          const chosen = selected.includes(person.id);
          return (
            <Pressable
              key={person.id}
              onPress={() => toggle(person.id)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: chosen ? t.surfaceHigh : t.surface,
                borderWidth: 2,
                borderColor: chosen ? t.text : t.border,
                paddingHorizontal: sp.md,
                paddingVertical: 12,
                marginBottom: 8,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 34, height: 34, borderWidth: 2, borderColor: t.border, alignItems: 'center', justifyContent: 'center', backgroundColor: t.bg }}>
                  <Syne size={11} style={{ color: t.text }}>{person.avatar}</Syne>
                </View>
                <View>
                  <Syne size={13} style={{ color: t.text, marginBottom: 2 }}>{person.name}</Syne>
                  <Sans size={11} color={t.textDim}>{person.activities.slice(0, 2).join(' · ')}</Sans>
                </View>
              </View>
              <Sans size={11} weight="700" color={chosen ? t.text : t.textDim}>{chosen ? 'Added' : 'Add'}</Sans>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: sp.lg, borderTopWidth: 2, borderTopColor: t.border, backgroundColor: t.bg }}>
        <NeoBtn full onPress={create} disabled={selected.length < 1}>Create Chat Group →</NeoBtn>
      </View>

      <CustomPrompt
        visible={promptVisible}
        title="Chat Group Created"
        message={`${name.trim() || 'New Group'} is ready. Start the conversation now.`}
        primaryAction="Open Chat"
        onPrimary={() => {
          setPromptVisible(false);
          if (createdGroupId) {
            navigation.navigate('Main', { screen: 'ChatTab', params: { groupId: createdGroupId } });
          }
        }}
        onClose={() => setPromptVisible(false)}
      />

      {notice ? (
        <View style={{ position: 'absolute', left: sp.lg, right: sp.lg, bottom: 92, backgroundColor: t.text, borderWidth: 2, borderColor: t.text, padding: 12 }}>
          <Sans size={12} color={t.bg}>{notice}</Sans>
        </View>
      ) : null}
    </View>
  );
}

