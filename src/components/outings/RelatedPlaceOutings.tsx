import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { supabase } from '../../lib/supabaseClient.ts';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { sp } from '../../theme/tokens.ts';
import { Sans, Syne } from '../Wordmark.tsx';

type RelatedOuting = { id: number; title: string; start_time: string };

export function RelatedPlaceOutings({ outingId, onOpen }: { outingId: number; onOpen: (id: number) => void }) {
  const { t } = useTheme();
  const [rows, setRows] = useState<RelatedOuting[]>([]);
  useEffect(() => {
    let active = true;
    async function load() {
      const { data, error } = await supabase.rpc('get_related_place_outings_v1', { p_outing: outingId });
      if (!active || error || !Array.isArray(data)) return;
      setRows(data.filter(row => Number.isSafeInteger(row.id) && row.id > 0 && row.id !== outingId &&
        typeof row.title === 'string' && row.title.trim() && Number.isFinite(Date.parse(row.start_time))));
    }
    void load().catch(() => {});
    return () => { active = false; };
  }, [outingId]);

  if (!rows.length) return null;
  return (
    <View style={{ paddingHorizontal: sp.lg, paddingBottom: sp.md }}>
      <Syne size={16} style={{ color: t.text, marginBottom: sp.sm }}>More outings here</Syne>
      {rows.map(row => {
        const date = new Date(row.start_time);
        const when = date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) +
          ' · ' + date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
        return (
          <Pressable key={row.id} accessibilityRole="button" onPress={() => onOpen(row.id)}
            accessibilityLabel={row.title + ', ' + when}
            style={{ minHeight: 52, justifyContent: 'center', gap: 2, paddingVertical: sp.sm, borderBottomWidth: 1, borderBottomColor: t.border }}>
            <Sans size={15} weight="600" color={t.text}>{row.title}</Sans>
            <Sans size={12} color={t.textMute}>{when}</Sans>
          </Pressable>
        );
      })}
    </View>
  );
}
