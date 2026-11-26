import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, ScrollView, TextInput, Pressable } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { Header } from '../components/Header';
import { Syne, Sans } from '../components/Wordmark';
import { NeoBtn } from '../components/NeoBtn';
import { sp } from '../theme/tokens';

import { CreateChatGroupResult, useAppStore } from '../store/appStore';
import { isUuid } from '../navigation/routeHelpers';
import { usePeopleSearch } from '../services/usePeopleSearch';

const createGroupNotice = (result: CreateChatGroupResult) => {
  if (result.status === 'member_required') return 'Add at least one member to create a group.';
  if (result.status === 'name_too_long') return 'Group name must be 60 characters or fewer.';
  if (result.status === 'backend_error') return 'Could not create the group. Please retry.';
  return 'This session cannot create groups for another user.';
};

export function CreateChatGroupScreen({ navigation }: any) {
  const { t } = useTheme();
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const owner = useAppStore(state => state.session?.user?.id);
  const { peopleResults, peopleLoading: loadingPeople, peopleError } = usePeopleSearch(query, owner);
  const creating = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const createChatGroup = useAppStore((s) => s.createChatGroup);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2600);
    return () => clearTimeout(timer);
  }, [notice]);

  const visiblePeople = useMemo(() => peopleResults
    .filter(person => isUuid(person.id) && person.id !== owner)
    .map(person => ({ ...person, name: person.name || person.username || 'Member' })), [peopleResults, owner]);
  const validSelected = useMemo(() => selected.filter((id) => isUuid(id)), [selected]);
  const hasInvalidSelected = validSelected.length !== selected.length;

  const toggle = (id: string) => {
    setSelected((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  };

  const create = async () => {
    if (creating.current || !validSelected.length) return;
    if (hasInvalidSelected) {
      setSelected(validSelected);
      setNotice('Remove unresolved members before creating the group.');
      return;
    }
    creating.current = true;
    setIsCreating(true);
    try {
      const result = await createChatGroup(name, validSelected);
      if (result.status !== 'created') {
        setNotice(createGroupNotice(result));
        return;
      }
      navigation.popTo('Main', { screen: 'ChatTab', params: { groupId: result.groupId } });
    } catch {
      setNotice('Could not create the group. Please retry.');
    } finally {
      creating.current = false;
      setIsCreating(false);
    }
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
          Members selected: {validSelected.length}
        </Sans>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: sp.lg, paddingBottom: 110 }}>
        {loadingPeople ? (
          <Sans size={12} color={t.textDim} style={{ marginBottom: 8 }}>Searching members...</Sans>
        ) : null}
        {!loadingPeople && query.trim().length < 2 ? (
          <Sans size={12} color={t.textDim} style={{ marginBottom: 8 }}>Type at least 2 characters to search members.</Sans>
        ) : null}
        {peopleError ? <Sans size={13} color={t.danger}>{peopleError}</Sans> : null}
        {!loadingPeople && !peopleError && query.trim().length >= 2 && !visiblePeople.length ? <Sans size={13} color={t.textDim}>No members found.</Sans> : null}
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
                  <Syne size={11} style={{ color: t.text }}>{person.name.slice(0, 2).toUpperCase()}</Syne>
                </View>
                <View>
                  <Syne size={13} style={{ color: t.text, marginBottom: 2 }}>{person.name}</Syne>
                  <Sans size={11} color={t.textDim}>{person.activities.slice(0, 2).join(' · ') || 'No activities set'}</Sans>
                </View>
              </View>
              <Sans size={11} weight="700" color={chosen ? t.text : t.textDim}>{chosen ? 'Added' : 'Add'}</Sans>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: sp.lg, borderTopWidth: 2, borderTopColor: t.border, backgroundColor: t.bg }}>
        <NeoBtn full onPress={create} disabled={validSelected.length < 1 || isCreating}>
          {isCreating ? 'Creating…' : 'Create Chat Group →'}
        </NeoBtn>
      </View>

      {notice ? (
        <View style={{ position: 'absolute', left: sp.lg, right: sp.lg, bottom: 92, backgroundColor: t.text, borderWidth: 2, borderColor: t.text, padding: 12 }}>
          <Sans size={12} color={t.bg}>{notice}</Sans>
        </View>
      ) : null}
    </View>
  );
}

