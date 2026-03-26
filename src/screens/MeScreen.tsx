import React, { useMemo, useState } from 'react';
import { View, ScrollView, Pressable, Text } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { sp } from '../theme/tokens';
import { skillInfo } from '../data/mock';
import { NeoCard } from '../components/NeoCard';
import { Header } from '../components/Header';
import { Syne, Sans } from '../components/Wordmark';
import { PtsTag, SkillTag, ActTag } from '../components/Tags';
import { useAppStore } from '../store/appStore';
import { CustomPrompt } from '../components/CustomPrompt';

export function MeScreen({ navigation }: any) {
  const { t, theme, toggle } = useTheme();
  const profile = useAppStore((s) => s.getProfile());

  const [prompt, setPrompt] = useState<{ visible: boolean; title: string; message: string }>({
    visible: false,
    title: '',
    message: '',
  });

  const cur = useMemo(() => skillInfo(profile.skill), [profile.skill]);
  const nextLevel = 700;
  const progressPct = Math.min(100, Math.round(((profile.points - cur.min) / (nextLevel - cur.min)) * 100));


  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header title="Me" showNotification={false} />
      <ScrollView contentContainerStyle={{ padding: sp.lg, paddingBottom: 100 }}>
        <NeoCard style={{ marginBottom: sp.md, padding: 0 }}>
          <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <View style={{ width: 64, height: 64, borderWidth: 2, borderColor: t.text, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surfaceHigh, shadowColor: t.shadow, shadowOffset: { width: 3, height: 3 }, shadowOpacity: 1, shadowRadius: 0, elevation: 3 }}>
              <Syne size={19} style={{ color: t.text }}>{profile.initials}</Syne>
            </View>
            <View style={{ flex: 1 }}>
              <Syne size={24} style={{ color: t.text, marginBottom: 4 }}>{profile.name}</Syne>
              <Sans size={12} color={t.textDim} style={{ marginBottom: 8 }}>{profile.city} · Member since {profile.memberSince}</Sans>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <SkillTag level={profile.skill} />
                <PtsTag pts={profile.points} />
                <Pressable onPress={() => navigation.navigate('EditProfile')} style={{ marginLeft: 'auto', paddingHorizontal: 12, paddingVertical: 6, borderWidth: 2, borderColor: t.text, backgroundColor: t.surfaceHigh }}>
                  <Sans size={10} weight="700" color={t.text}>EDIT</Sans>
                </Pressable>
              </View>
            </View>
          </View>
          
          {profile.bio ? (
            <View style={{ paddingHorizontal: sp.md, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.border }}>
              <Sans size={13} color={t.textSub} style={{ lineHeight: 18 }}>{profile.bio}</Sans>
            </View>
          ) : null}

          {profile.activities.length > 0 ? (
            <View style={{ paddingHorizontal: sp.md, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.border }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {profile.activities.map((act) => (
                  <ActTag key={act} id={act} />
                ))}
              </View>
            </View>
          ) : null}

          <View style={{ paddingHorizontal: sp.md, paddingVertical: 12 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
              <Sans size={11} color={t.textMute}>Level Progress</Sans>
              <Sans size={11} color={t.textDim}>{nextLevel - profile.points} pts to next level</Sans>
            </View>
            <View style={{ height: 4, backgroundColor: t.border }}>
              <View style={{ width: `${progressPct}%`, height: '100%', backgroundColor: t.text }} />
            </View>
          </View>
        </NeoCard>

        <NeoCard style={{ marginBottom: sp.md, padding: 0, flexDirection: 'row' }}>
          <View style={{ flex: 1, alignItems: 'center', paddingVertical: 14, borderRightWidth: 1, borderRightColor: t.border }}>
            <Syne size={26} style={{ color: t.text, marginBottom: 2 }}>{profile.sessions}</Syne>
            <Sans size={10} color={t.textDim} style={{ textTransform: 'uppercase' }}>Sessions</Sans>
          </View>
          <View style={{ flex: 1, alignItems: 'center', paddingVertical: 14, borderRightWidth: 1, borderRightColor: t.border }}>
            <Syne size={26} style={{ color: t.text, marginBottom: 2 }}>{profile.streak}🔥</Syne>
            <Sans size={10} color={t.textDim} style={{ textTransform: 'uppercase' }}>Streak</Sans>
          </View>
          <View style={{ flex: 1, alignItems: 'center', paddingVertical: 14 }}>
            <Syne size={26} style={{ color: t.text, marginBottom: 2 }}>#{profile.rank}</Syne>
            <Sans size={10} color={t.textDim} style={{ textTransform: 'uppercase' }}>City Rank</Sans>
          </View>
        </NeoCard>

        <NeoCard style={{ marginBottom: sp.md, padding: 0 }}>
          <View style={{ paddingHorizontal: sp.md, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.border }}>
            <Syne size={14} style={{ color: t.text }}>Recent Activity</Syne>
          </View>
          {profile.recent.map((entry, i) => (
            <View key={entry.event} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: sp.md, paddingVertical: 12, borderBottomWidth: i < profile.recent.length - 1 ? 1 : 0, borderBottomColor: t.border }}>
              <View>
                <Sans size={13} weight="600" color={t.text}>{entry.event}</Sans>
                <Sans size={11} color={t.textDim}>{entry.date}</Sans>
              </View>
              <Syne size={16} style={{ color: t.text }}>+{entry.pts}</Syne>
            </View>
          ))}
        </NeoCard>

        <NeoCard style={{ marginBottom: sp.md, padding: 0 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: sp.md, paddingVertical: 14 }}>
            <Sans size={14} weight="500" color={t.text}>Dark Mode</Sans>
            <Pressable
              onPress={toggle}
              style={{
                width: 44,
                height: 24,
                backgroundColor: t.surfaceHigh,
                borderWidth: 2,
                borderColor: t.border,
                position: 'relative',
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 2,
              }}
            >
              <View
                style={{
                  width: 16,
                  height: 16,
                  backgroundColor: t.text,
                  position: 'absolute',
                  left: theme === 'dark' ? 22 : 2,
                }}
              />
              <Text style={{ fontFamily: 'Syne_800ExtraBold', fontSize: 7, color: t.textMute, marginLeft: theme === 'dark' ? 2 : 22 }}>
                {theme === 'dark' ? '☀' : '☽'}
              </Text>
            </Pressable>
          </View>
        </NeoCard>

        <NeoCard style={{ padding: 0 }}>
          {[
            { label: 'My Outings', action: () => navigation.navigate('MyOutings') },
            { label: 'Notifications', action: () => navigation.navigate('Notifications') },
            { label: 'Sign Out', action: () => setPrompt({ visible: true, title: 'Sign out', message: 'Sign-out flow will be connected to auth in the next backend pass.' }) },
          ].map((item, i, arr) => (
            <Pressable
              key={item.label}
              onPress={item.action}
              style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: sp.md, paddingVertical: 14, borderBottomWidth: i < arr.length - 1 ? 1 : 0, borderBottomColor: t.border }}
            >
              <Sans size={14} weight={item.label === 'Sign Out' ? '700' : '500'} color={item.label === 'Sign Out' ? t.danger : t.text}>{item.label}</Sans>
              {item.label !== 'Sign Out' ? <Text style={{ color: t.textDim, fontSize: 17 }}>›</Text> : null}
            </Pressable>
          ))}
        </NeoCard>

        <Sans size={11} color={t.textDim} style={{ textAlign: 'center', marginTop: sp.md }}>
          Top {Math.round((profile.rank / profile.cityTotal) * 100)}% in your city
        </Sans>
      </ScrollView>

      <CustomPrompt
        visible={prompt.visible}
        title={prompt.title}
        message={prompt.message}
        primaryAction="Close"
        onPrimary={() => setPrompt((p) => ({ ...p, visible: false }))}
        onClose={() => setPrompt((p) => ({ ...p, visible: false }))}
      />
    </View>
  );
}
