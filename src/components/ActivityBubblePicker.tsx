import React, { useMemo, useRef, useState } from 'react';
import { View, FlatList, ScrollView, TextInput, Pressable, Text, Modal, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { Syne, Sans } from './Wordmark';
import { sp } from '../theme/tokens';
import { ACTIVITY_CATEGORIES, Activity } from '../data/catalog';
import { createCustomActivity, resolveActivityIds, useActivityCatalog, useLoadCustomActivities } from '../services/activityService';
import { useAppStore } from '../store/appStore';

interface ActivityBubblePickerProps {
  /** Currently selected activity IDs */
  selected: string[];
  /** Called when selection changes */
  onToggle: (id: string) => void;
  /** If true, only allow single selection */
  single?: boolean;
  /** Optional max selections */
  max?: number;
  /** Show as a full-screen modal */
  modal?: boolean;
  /** If modal, controls visibility */
  visible?: boolean;
  /** Close callback for modal mode */
  onClose?: () => void;
  /** Title override */
  title?: string;
  /** Show the 'Add yours' custom activity button */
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
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 999,
        borderWidth: 2,
        borderColor: sel ? t.text : t.border,
        backgroundColor: sel ? t.text : t.surface,
        opacity: atMax ? 0.4 : 1,
      }}
    >
      <Text style={{ fontSize: 16 }}>{item.emoji}</Text>
      <Sans size={12} weight={sel ? '700' : '500'} color={sel ? t.bg : t.textSub}>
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

  // Filter by search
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

  // Group by category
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


  // O(1) selection lookup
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
      Alert.alert('Activity unavailable', error instanceof Error ? error.message : 'Please try again.');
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
      Alert.alert('Could not add activity', error instanceof Error ? error.message : 'Please try again.');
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
      {/* Header */}
      <View style={{ paddingHorizontal: sp.lg, paddingTop: sp.lg, paddingBottom: sp.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <Syne size={22} style={{ color: t.text }}>{title}</Syne>
          {modal && onClose && (
            <Pressable onPress={onClose} style={{ padding: 4 }}>
              <Sans size={12} weight="700" color={t.textDim}>Done</Sans>
            </Pressable>
          )}
        </View>
        <Sans size={12} color={t.textDim} style={{ marginBottom: 12 }}>
          {selected.length} selected{max ? ` · max ${max}` : ''}
        </Sans>

        {/* Search bar */}
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search activities..."
          placeholderTextColor={t.textDim}
          style={{
            backgroundColor: t.surface,
            borderWidth: 2,
            borderColor: t.border,
            borderRadius: 999,
            paddingHorizontal: 16,
            paddingVertical: 10,
            color: t.text,
            fontFamily: 'DMSans_500Medium',
            fontSize: 14,
            marginBottom: 12,
          }}
        />
      </View>

      {/* Category chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ minHeight: 44, maxHeight: 44 }}
        contentContainerStyle={{ paddingHorizontal: sp.lg, alignItems: 'center' }}
      >
        <Pressable
          onPress={() => setActiveCategory(null)}
          style={{
            paddingHorizontal: 16,
            paddingVertical: 10,
            borderRadius: 999,
            borderWidth: 2,
            borderColor: !activeCategory ? t.text : t.border,
            backgroundColor: !activeCategory ? t.text : t.surface,
            marginRight: 8,
          }}
        >
          <Sans size={12} weight="700" color={!activeCategory ? t.bg : t.textSub}>All</Sans>
        </Pressable>
        {activeCats.map((cat) => (
          <Pressable
            key={cat}
            onPress={() => setActiveCategory(activeCategory === cat ? null : cat)}
            style={{
              paddingHorizontal: 16,
              paddingVertical: 10,
              borderRadius: 999,
              borderWidth: 2,
              borderColor: activeCategory === cat ? t.text : t.border,
              backgroundColor: activeCategory === cat ? t.text : t.surface,
              marginRight: 8,
            }}
          >
            <Sans size={12} weight="700" color={activeCategory === cat ? t.bg : t.textSub}>{cat}</Sans>
          </Pressable>
        ))}
      </ScrollView>
      <View style={{ height: 12 }} />

      {/* Bubbles */}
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
        {/* No results */}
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

        {/* Add yours button */}
        {showAddCustom && !selectionFull && (
          <Pressable
            onPress={() => setAddingCustom(true)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              paddingHorizontal: 16,
              paddingVertical: 12,
              borderRadius: 999,
              borderWidth: 2,
              borderColor: t.border,
              borderStyle: 'dashed',
              backgroundColor: t.surface,
              alignSelf: 'flex-start',
              marginTop: 16,
            }}
          >
            <Text style={{ fontSize: 16 }}>➕</Text>
            <Sans size={12} weight="600" color={t.textMute}>Can't find it? Add yours</Sans>
          </Pressable>
        )}
        </>}
      />

      {/* Add Custom Modal */}
      <Modal visible={addingCustom} transparent animationType="fade" onRequestClose={closeCustomForm}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <Pressable onPress={closeCustomForm} style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'flex-end' }}>
            <Pressable onPress={(e) => e.stopPropagation()} style={{ backgroundColor: t.bg, borderTopWidth: 2, borderTopColor: t.border, padding: sp.lg, paddingBottom: 40 }}>
              <View style={{ height: 4, backgroundColor: t.text, width: 40, alignSelf: 'center', marginBottom: 16, borderRadius: 2 }} />
              <Syne size={18} style={{ color: t.text, marginBottom: 16 }}>Add Custom Activity</Syne>

              <Sans size={11} color={t.textDim} style={{ marginBottom: 6, textTransform: 'uppercase' }}>Name</Sans>
              <TextInput
                value={customName}
                onChangeText={(v) => setCustomName(v.slice(0, 30))}
                placeholder="e.g. Slacklining"
                placeholderTextColor={t.textDim}
                maxLength={30}
                style={{
                  backgroundColor: t.surface,
                  borderWidth: 2,
                  borderColor: t.border,
                  padding: sp.md,
                  color: t.text,
                  fontFamily: 'DMSans_500Medium',
                  fontSize: 15,
                  marginBottom: 12,
                }}
              />

              <Sans size={11} color={t.textDim} style={{ marginBottom: 6, textTransform: 'uppercase' }}>Emoji</Sans>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 20 }}>
                {['✨', '🎯', '🌟', '🎪', '🏆', '🧩', '🌈', '🔮'].map((e) => (
                  <Pressable
                    key={e}
                    onPress={() => setCustomEmoji(e)}
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 20,
                      borderWidth: 2,
                      borderColor: customEmoji === e ? t.text : t.border,
                      backgroundColor: customEmoji === e ? t.surfaceHigh : t.surface,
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
                  backgroundColor: customName.trim() ? t.text : t.border,
                  paddingVertical: 14,
                  alignItems: 'center',
                  borderRadius: 999,
                }}
              >
                <Sans size={14} weight="700" color={t.bg}>{busy ? 'Saving…' : 'Add & Select'}</Sans>
              </Pressable>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );

  if (modal) {
    return (
      <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
        {content}
      </Modal>
    );
  }

  return content;
}


