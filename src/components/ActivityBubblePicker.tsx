import React, { useMemo, useRef, useState } from 'react';
import { View, FlatList, ScrollView, TextInput, Pressable, Text, Modal, KeyboardAvoidingView, Platform } from 'react-native';
import { showAppAlert } from './AppDialog.tsx';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext.tsx';
import { Syne, Sans } from './Wordmark.tsx';
import { sp } from '../theme/tokens.ts';
import { ACTIVITY_CATEGORIES, Activity } from '../lib/catalog.ts';
import { createCustomActivity, resolveActivityIds, useActivityCatalog, useLoadCustomActivities } from '../features/activities/activityService.ts';
import { useAppStore } from '../store/appStore.ts';

interface ActivityBubblePickerProps {
  selected: string[];
  onToggle: (id: string) => void;
  single?: boolean;
  max?: number;
  modal?: boolean;
  visible?: boolean;
  onClose?: () => void;
  title?: string;
  showAddCustom?: boolean;
}

const BubbleItem = React.memo(function BubbleItem({
  item,
  sel,
  atMax,
  onToggle,
  t,
}: {
  item: Activity;
  sel: boolean;
  atMax: boolean;
  onToggle: (id: string) => void;
  t: any;
}) {
  return (
    <Pressable
      onPress={() => !atMax && onToggle(item.id)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 13,
        minHeight: 40,
        borderRadius: 10,
        borderWidth: 2,
        borderBottomWidth: 3.5,
        borderColor: t.borderHi,
        backgroundColor: sel ? t.invBg : t.surface,
        opacity: atMax ? 0.4 : 1,
      }}
    >
      <Text style={{ fontSize: 16 }}>{item.emoji}</Text>
      <Sans size={12} weight="700" color={sel ? t.inv : t.text}>
        {item.label}
      </Sans>
    </Pressable>
  );
});

const BubbleGrid = React.memo(function BubbleGrid({
  items,
  selectedSet,
  onToggle,
  single,
  max,
  selectedCount,
  t,
}: {
  items: Activity[];
  selectedSet: Set<string>;
  onToggle: (id: string) => void;
  single?: boolean;
  max?: number;
  selectedCount: number;
  t: any;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map((a) => {
        const sel = selectedSet.has(a.id);
        const atMax = !sel && !single && max !== undefined && selectedCount >= max;
        return <BubbleItem key={a.id} item={a} sel={sel} atMax={atMax} onToggle={onToggle} t={t} />;
      })}
    </View>
  );
});

export function ActivityBubblePicker({
  selected,
  onToggle,
  single,
  max,
  modal,
  visible,
  onClose,
  title = 'What moves you?',
  showAddCustom = false,
}: ActivityBubblePickerProps) {
  const { t } = useTheme();
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [addingCustom, setAddingCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customEmoji, setCustomEmoji] = useState('✨');

  const owner = useAppStore(state => state.session?.user?.id);
  const catalog = useActivityCatalog();
  const allActivities = useMemo(() => {
    const savedLabels = new Set(catalog.filter(item => !item.id.startsWith('custom-')).map(item => item.label.toLowerCase()));
    return catalog.filter(item => !item.id.startsWith('custom-') || selected.includes(item.id) || !savedLabels.has(item.label.toLowerCase()));
  }, [catalog, selected]);
  const load = useLoadCustomActivities(!modal || !!visible || selected.some(id => id.startsWith('custom:')), selected);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return allActivities;
    return allActivities.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        (a.category || '').toLowerCase().includes(q),
    );
  }, [search, allActivities]);

  const grouped = useMemo(() => {
    const cats: Record<string, Activity[]> = {};
    for (const a of filtered) {
      const cat = a.category || 'Other';
      if (!cats[cat]) cats[cat] = [];
      cats[cat].push(a);
    }
    return cats;
  }, [filtered]);

  const activeCats = useMemo(() => {
    return ACTIVITY_CATEGORIES.filter((c) => (grouped[c]?.length || 0) > 0);
  }, [grouped]);


  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const selectedCount = selected.length;

  const selectionFull = !single && max !== undefined && selectedCount >= max;

  const toggleActivity = async (id: string) => {
    if (selectedSet.has(id) || !id.startsWith('custom-')) {
      onToggle(id);
      return;
    }
    if (saving.current) return;
    saving.current = true;
    try {
      const [canonical] = await resolveActivityIds(owner, [id]);
      if (!selectedSet.has(canonical)) onToggle(canonical);
    } catch (error) {
      showAppAlert('Activity unavailable', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      saving.current = false;
    }
  };

  const handleAddCustom = async () => {
    const name = customName.trim();
    if (saving.current || !name || selectionFull) return;
    saving.current = true;
    setBusy(true);
    try {
      const activity = await createCustomActivity(owner, name, customEmoji || '✨');
      if (!selectedSet.has(activity.id)) onToggle(activity.id);
      setCustomName('');
      setCustomEmoji('✨');
      setAddingCustom(false);
    } catch (error) {
      showAppAlert('Could not add activity', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  const closeCustomForm = () => {
    if (!saving.current) setAddingCustom(false);
  };

  const content = (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ paddingHorizontal: sp.lg, paddingTop: sp.md, paddingBottom: sp.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <Syne size={22} style={{ color: t.text }}>{title}</Syne>
          {modal && onClose && (
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={{
                paddingHorizontal: 14,
                minHeight: 36,
                justifyContent: 'center',
                borderRadius: 8,
                borderWidth: 2,
                borderBottomWidth: 3.5,
                borderColor: t.borderHi,
                backgroundColor: t.invBg,
              }}
            >
              <Sans size={12} weight="700" color={t.inv}>Done</Sans>
            </Pressable>
          )}
        </View>
        <Sans size={12} weight="600" color={t.textMute} style={{ marginBottom: 12 }}>
          {selected.length} selected{max ? ` · max ${max}` : ''}
        </Sans>

        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search activities..."
          placeholderTextColor={t.textMute}
          style={{
            backgroundColor: t.surface,
            borderWidth: 2,
            borderBottomWidth: 4,
            borderColor: t.borderHi,
            borderRadius: 12,
            paddingHorizontal: 14,
            minHeight: 46,
            color: t.text,
            fontFamily: 'DMSans_500Medium',
            fontSize: 14,
            marginBottom: 10,
          }}
        />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ minHeight: 46, maxHeight: 46 }}
        contentContainerStyle={{ paddingHorizontal: sp.lg, alignItems: 'center' }}
      >
        <Pressable
          onPress={() => setActiveCategory(null)}
          style={{
            paddingHorizontal: 14,
            minHeight: 38,
            justifyContent: 'center',
            borderRadius: 8,
            borderWidth: 2,
            borderBottomWidth: 3.5,
            borderColor: t.borderHi,
            backgroundColor: !activeCategory ? t.invBg : t.surface,
            marginRight: 8,
          }}
        >
          <Sans size={12} weight="700" color={!activeCategory ? t.inv : t.text}>All</Sans>
        </Pressable>
        {activeCats.map((cat) => (
          <Pressable
            key={cat}
            onPress={() => setActiveCategory(activeCategory === cat ? null : cat)}
            style={{
              paddingHorizontal: 14,
              minHeight: 38,
              justifyContent: 'center',
              borderRadius: 8,
              borderWidth: 2,
              borderBottomWidth: 3.5,
              borderColor: t.borderHi,
              backgroundColor: activeCategory === cat ? t.invBg : t.surface,
              marginRight: 8,
            }}
          >
            <Sans size={12} weight="700" color={activeCategory === cat ? t.inv : t.text}>{cat}</Sans>
          </Pressable>
        ))}
      </ScrollView>
      <View style={{ height: 12 }} />

      <FlatList
        data={activeCategory ? activeCats.filter(cat => cat === activeCategory) : activeCats}
        keyExtractor={cat => cat}
        initialNumToRender={2}
        maxToRenderPerBatch={2}
        windowSize={5}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: sp.lg, paddingBottom: 120 }}
        renderItem={({ item: cat }) => (
          <View style={{ marginBottom: activeCategory ? 0 : 20 }}>
            {!activeCategory && <Syne size={13} style={{ color: t.textMute, letterSpacing: 1.2, marginBottom: 10, textTransform: 'uppercase' }}>{cat}</Syne>}
            <BubbleGrid items={grouped[cat]} selectedSet={selectedSet} onToggle={toggleActivity} single={single} max={max} selectedCount={selectedCount} t={t} />
          </View>
        )}
        ListFooterComponent={<>
        {filtered.length === 0 && (
          <View style={{ alignItems: 'center', paddingVertical: 32 }}>
            <Text style={{ fontSize: 32, marginBottom: 8 }}>🔍</Text>
            <Sans size={14} color={t.textDim}>No activities match "{search}"</Sans>
          </View>
        )}

        {load.error && (
          <Pressable onPress={load.retry}>
            <Sans size={12} color={t.textSub}>Could not load saved activities. Tap to retry.</Sans>
          </Pressable>
        )}

        {showAddCustom && !selectionFull && (
          <Pressable
            onPress={() => setAddingCustom(true)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              paddingHorizontal: 14,
              minHeight: 42,
              borderRadius: 10,
              borderWidth: 2,
              borderBottomWidth: 3.5,
              borderColor: t.borderHi,
              backgroundColor: t.surface,
              alignSelf: 'flex-start',
              marginTop: 16,
            }}
          >
            <Text style={{ fontSize: 16 }}>➕</Text>
            <Sans size={12} weight="700" color={t.text}>Can't find it? Add yours</Sans>
          </Pressable>
        )}
        </>}
      />

      <Modal visible={addingCustom} transparent animationType="none" onRequestClose={closeCustomForm}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <Pressable onPress={closeCustomForm} style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'flex-end' }}>
            <Pressable onPress={(e) => e.stopPropagation()} style={{ backgroundColor: t.surface, borderTopWidth: 2, borderTopColor: t.borderHi, borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: sp.lg, paddingBottom: 40 }}>
              <View style={{ height: 4, backgroundColor: t.borderHi, width: 40, alignSelf: 'center', marginBottom: 16, borderRadius: 2 }} />
              <Syne size={18} style={{ color: t.text, marginBottom: 16 }}>Add Custom Activity</Syne>

              <Sans size={11} weight="700" color={t.textMute} style={{ marginBottom: 6, textTransform: 'uppercase' }}>Name</Sans>
              <TextInput
                value={customName}
                onChangeText={(v) => setCustomName(v.slice(0, 30))}
                placeholder="e.g. Slacklining"
                placeholderTextColor={t.textMute}
                maxLength={30}
                style={{
                  backgroundColor: t.bg,
                  borderWidth: 2,
                  borderBottomWidth: 4,
                  borderColor: t.borderHi,
                  borderRadius: 12,
                  padding: sp.md,
                  color: t.text,
                  fontFamily: 'DMSans_500Medium',
                  fontSize: 15,
                  marginBottom: 12,
                }}
              />

              <Sans size={11} weight="700" color={t.textMute} style={{ marginBottom: 6, textTransform: 'uppercase' }}>Emoji</Sans>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 20 }}>
                {['✨', '🎯', '🌟', '🎪', '🏆', '🧩', '🌈', '🔮'].map((e) => (
                  <Pressable
                    key={e}
                    onPress={() => setCustomEmoji(e)}
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 10,
                      borderWidth: 2,
                      borderBottomWidth: 3.5,
                      borderColor: t.borderHi,
                      backgroundColor: customEmoji === e ? t.invBg : t.surface,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text style={{ fontSize: 18 }}>{e}</Text>
                  </Pressable>
                ))}
              </View>

              <Pressable
                onPress={handleAddCustom} disabled={busy || !customName.trim() || selectionFull}
                style={{
                  backgroundColor: customName.trim() ? t.invBg : t.surfaceHigh,
                  borderWidth: 2,
                  borderBottomWidth: 4,
                  borderColor: t.borderHi,
                  minHeight: 46,
                  justifyContent: 'center',
                  alignItems: 'center',
                  borderRadius: 10,
                }}
              >
                <Sans size={14} weight="700" color={customName.trim() ? t.inv : t.textMute}>{busy ? 'Saving…' : 'Add & Select'}</Sans>
              </Pressable>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );

  if (modal) {
    return (
      <Modal visible={visible} presentationStyle="fullScreen" statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={onClose}>
        <SafeAreaProvider style={{ backgroundColor: t.bg }}>
          <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: t.bg }}>
            {content}
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>
    );
  }

  return content;
}


