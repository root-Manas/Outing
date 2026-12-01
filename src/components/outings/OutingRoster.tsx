import React, { useEffect, useRef, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Sans, Syne } from '../Wordmark.tsx';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { supabase } from '../../lib/supabaseClient.ts';
import { useAppStore, normalizeMediaUrl } from '../../store/appStore.ts';

type Member = { user_id: string; display_name: string; avatar_url?: string };
export function OutingRoster({ outing, owner, openProfile }: { outing: number; owner: string; openProfile: (uid: string) => void }) {
  const { t } = useTheme();
  const [open, setOpen] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [more, setMore] = useState(false);
  const generation = useRef(0);
  useEffect(() => () => { generation.current++; }, []);
  async function load(after?: string) {
    const revision = ++generation.current;
    setBusy(true);
    setError(false);
    try {
      const result = await supabase.rpc('get_outing_roster_v1', { p_outing: outing, p_after: after || null });
      if (result.error || !Array.isArray(result.data)) throw new Error();
      if (generation.current !== revision || useAppStore.getState().session?.user.id !== owner) return;
      const rows: Member[] = result.data;
      setMembers(previous => after ? [...previous, ...rows] : rows);
      setMore(rows.length === 40);
    } catch {
      if (revision === generation.current) setError(true);
    } finally {
      if (revision === generation.current) setBusy(false);
    }
  }
  return <View style={{ paddingHorizontal: 20, paddingVertical: 10 }}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => {
      setOpen(!open);
      if (!open) { setMembers([]); void load(); } else { generation.current++; setBusy(false); }
    }} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Syne size={16} style={{ color: t.text }}>Who's going</Syne>
      <Sans color={t.accent}>{open ? 'Hide' : 'View'}</Sans>
    </Pressable>
    {open && <>
      {members.map(member => {
        const avatar = normalizeMediaUrl(member.avatar_url);
        return <Pressable key={member.user_id} accessibilityRole="button" onPress={() => openProfile(member.user_id)}
          style={{ minHeight: 46, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          {avatar ? <Image source={{ uri: avatar }} style={{ width: 30, height: 30, borderRadius: 15 }} /> :
            <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: t.surfaceHigh, alignItems: 'center', justifyContent: 'center' }}>
              <Sans color={t.textSub}>{member.display_name.slice(0, 1)}</Sans></View>}
          <Sans color={t.text}>{member.display_name}</Sans>
        </Pressable>;
      })}
      {busy ? <Sans color={t.textSub}>Loading members…</Sans> :
        (error || more) ? <Pressable accessibilityRole="button" style={{ paddingVertical: 12 }}
          onPress={() => void load(members[members.length - 1]?.user_id)}><Sans color={t.accent}>{error ? 'Retry' : 'Show more'}</Sans></Pressable>
        : !members.length && <Sans color={t.textSub}>No members to display.</Sans>}
    </>}
  </View>;
}

