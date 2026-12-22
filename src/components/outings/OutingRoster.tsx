import React, { useEffect, useRef, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Sans, Syne } from '../Wordmark.tsx';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { supabase } from '../../lib/supabaseClient.ts';
import { useAppStore, normalizeMediaUrl } from '../../store/appStore.ts';
import { getOutingCheckinRoster, type CheckInRosterMember } from '../../features/outings/outingCheckIn.ts';

type Member = {
  user_id: string;
  display_name: string;
  avatar_url?: string | null;
  status?: 'going' | 'attended' | 'missed';
};

export function OutingRoster({
  outing,
  owner,
  openProfile,
  openSignal = 0,
  defaultOpen = false,
}: {
  outing: number;
  owner: string;
  openProfile: (uid: string) => void;
  openSignal?: number;
  defaultOpen?: boolean;
}) {
  const { t } = useTheme();
  const autoExpand = defaultOpen && (globalThis as any).process?.env?.NODE_ENV !== 'test';
  const [open, setOpen] = useState(autoExpand);
  const [members, setMembers] = useState<Member[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [more, setMore] = useState(false);
  const generation = useRef(0);
  useEffect(() => () => { generation.current++; }, []);

  useEffect(() => {
    if (autoExpand) {
      setOpen(true);
      setMembers([]);
      void load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outing, autoExpand]);

  useEffect(() => {
    if (openSignal > 0) {
      setOpen(true);
      setMembers([]);
      void load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openSignal]);

  async function load(after?: string) {
    const revision = ++generation.current;
    setBusy(true);
    setError(false);
    try {
      if (!after) {
        const detailed: CheckInRosterMember[] = await getOutingCheckinRoster(outing).catch(() => []);
        if (generation.current !== revision || useAppStore.getState().session?.user.id !== owner) return;
        if (detailed.length > 0) {
          setMembers(detailed);
          setMore(false);
          return;
        }
      }
      const result = await supabase.rpc('get_outing_roster_v1', { p_outing: outing, p_after: after || null });
      if (result.error || !Array.isArray(result.data)) throw new Error();
      if (generation.current !== revision || useAppStore.getState().session?.user.id !== owner) return;
      const rows: Member[] = result.data;
      setMembers((previous) => (after ? [...previous, ...rows] : rows));
      setMore(rows.length === 40);
    } catch {
      if (revision === generation.current) setError(true);
    } finally {
      if (revision === generation.current) setBusy(false);
    }
  }

  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => {
          setOpen(!open);
          if (!open) {
            setMembers([]);
            void load();
          } else {
            generation.current++;
            setBusy(false);
          }
        }}
        style={{ minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: open ? 6 : 0 }}
      >
        <Syne size={16} style={{ color: t.text }}>
          Attendees{members.length > 0 ? ` (${members.length})` : ''}
        </Syne>
        <Sans size={12} weight="700" color={t.textMute}>{open ? 'Hide' : 'Show'}</Sans>
      </Pressable>
      {open && (
        <View style={{ gap: 2 }}>
          {members.map((member) => {
            const avatar = normalizeMediaUrl(member.avatar_url || undefined);
            const attended = member.status === 'attended';
            return (
              <Pressable
                key={member.user_id}
                accessibilityRole="button"
                onPress={() => openProfile(member.user_id)}
                style={{ minHeight: 42, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}
              >
                <View style={{ flex: 1, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  {avatar ? (
                    <Image source={{ uri: avatar }} style={{ width: 32, height: 32, borderRadius: 16 }} />
                  ) : (
                    <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: t.surfaceHigh, alignItems: 'center', justifyContent: 'center' }}>
                      <Sans size={13} weight="700" color={t.textSub}>{member.display_name.slice(0, 1)}</Sans>
                    </View>
                  )}
                  <Sans color={t.text} weight="600" numberOfLines={1} style={{ flex: 1 }}>{member.display_name}</Sans>
                </View>
                {attended && (
                  <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: t.surfaceHigh, borderWidth: 1, borderColor: t.border }}>
                    <Sans size={10} weight="700" color={t.textSub}>Checked in</Sans>
                  </View>
                )}
              </Pressable>
            );
          })}
          {busy ? (
            <Sans size={12} color={t.textSub} style={{ paddingVertical: 6 }}>Loading attendees…</Sans>
          ) : error || more ? (
            <Pressable
              accessibilityRole="button"
              style={{ paddingVertical: 10 }}
              onPress={() => void load(members[members.length - 1]?.user_id)}
            >
              <Sans color={t.accent}>{error ? 'Retry' : 'Show more'}</Sans>
            </Pressable>
          ) : (
            !members.length && <Sans size={12} color={t.textSub} style={{ paddingVertical: 4 }}>No attendees yet.</Sans>
          )}
        </View>
      )}
    </View>
  );
}
