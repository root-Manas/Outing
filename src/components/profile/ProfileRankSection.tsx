import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { skillInfo } from '../../lib/catalog.ts';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { Header } from '../Header.tsx';
import { Sans, Syne } from '../Wordmark.tsx';

export interface XpEvent {
  event: string;
  pts: number;
  date: string;
}

interface Props {
  points: number;
  skill: string;
  streak: number;
  sessions: number;
  rank: number;
  city: string;
  hostedCount: number;
  attendedCount: number;
  postsCount: number;
  followersCount: number;
  recent: XpEvent[];
}

interface Milestone {
  id: string;
  title: string;
  subtitle: string;
  unlocked: boolean;
  icon: 'bolt' | 'flag' | 'users' | 'spark' | 'flame';
}

function MilestoneIcon({ kind, color }: { kind: Milestone['icon']; color: string }) {
  if (kind === 'bolt') {
    return (
      <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
        <Path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z" fill={color} />
      </Svg>
    );
  }
  if (kind === 'flag') {
    return (
      <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
        <Path d="M5 21V4m0 0h11l-2 4 2 4H5" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  }
  if (kind === 'users') {
    return (
      <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
        <Path d="M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" />
        <Path d="M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z" fill="none" stroke={color} strokeWidth={1.9} />
        <Path d="M22 19v-1a4 4 0 0 0-3-3.85M16 3.13a3.5 3.5 0 0 1 0 6.75" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" />
      </Svg>
    );
  }
  if (kind === 'flame') {
    return (
      <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
        <Path
          d="M12 2c.5 4-3 5.5-3 9a3 3 0 0 0 6 0c0-1.5-.5-2.8-1-4 2.5 1.5 4 4 4 7a6 6 0 1 1-12 0c0-4.5 3.2-7.8 6-12z"
          fill="none"
          stroke={color}
          strokeWidth={1.9}
          strokeLinejoin="round"
        />
      </Svg>
    );
  }
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
      <Path
        d="M12 3l2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.6-.8L12 3z"
        fill="none"
        stroke={color}
        strokeWidth={1.9}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function profileLevel(points: number) {
  return Math.max(1, Math.floor(Math.max(0, points) / 100) + 1);
}

export function ProfileRankSection({
  points,
  skill,
  streak,
  sessions,
  rank,
  city,
  hostedCount,
  attendedCount,
  postsCount,
  followersCount,
  recent,
}: Props) {
  const { t } = useTheme();
  const [modalOpen, setModalOpen] = useState(false);

  const safePoints = Math.max(0, points || 0);
  const level = profileLevel(safePoints);
  const levelFloor = (level - 1) * 100;
  const levelCeiling = level * 100;
  const progressPct = Math.min(100, Math.max(0, Math.round(((safePoints - levelFloor) / 100) * 100)));
  const remaining = Math.max(0, levelCeiling - safePoints);
  const tier = skillInfo(skill);

  const milestones = useMemo<Milestone[]>(
    () => [
      { id: 'warrior', title: 'Weekend Warrior', subtitle: '5 outings', unlocked: hostedCount + attendedCount >= 5 || sessions >= 5, icon: 'bolt' },
      { id: 'host', title: 'First Host', subtitle: 'Hosted 1st', unlocked: hostedCount >= 1, icon: 'flag' },
      { id: 'pioneer', title: 'Social Spark', subtitle: '10 followers', unlocked: followersCount >= 10, icon: 'users' },
      { id: 'story', title: 'Storyteller', subtitle: '5 posts', unlocked: postsCount >= 5, icon: 'spark' },
      { id: 'streak', title: 'Streak Keeper', subtitle: '3+ streak', unlocked: streak >= 3, icon: 'flame' },
    ],
    [attendedCount, followersCount, hostedCount, postsCount, sessions, streak],
  );

  const unlockedCount = milestones.filter(m => m.unlocked).length;

  return (
    <View style={styles.container}>
      <View style={[styles.rankCard, { backgroundColor: t.surface, borderColor: t.borderHi }]}>
        <View style={styles.rankTop}>
          <View style={styles.rankTitleWrap}>
            <Sans size={10} weight="700" color={t.textMute} style={styles.eyebrow}>
              CURRENT RANK
            </Sans>
            <Syne size={17} style={{ color: t.text }}>
              Level {level} · {tier.label}
            </Syne>
          </View>
          <View
            style={[
              styles.streakPill,
              {
                backgroundColor: streak > 0 ? t.invBg : t.surface,
                borderColor: t.borderHi,
              },
            ]}
          >
            <MilestoneIcon kind="flame" color={streak > 0 ? t.inv : t.textMute} />
            <Sans size={11} weight="700" color={streak > 0 ? t.inv : t.textMute}>
              {streak > 0 ? `${streak}-Day Streak` : 'Start a Streak'}
            </Sans>
          </View>
        </View>

        <View style={styles.xpRow}>
          <Sans size={12} weight="700" color={t.text}>
            {safePoints.toLocaleString()} / {levelCeiling.toLocaleString()} XP
          </Sans>
          <Sans size={12} color={t.textMute}>
            {safePoints === 0 ? 'Host or join to earn XP' : `${remaining} XP to Level ${level + 1}`}
          </Sans>
        </View>

        <View style={[styles.progressTrack, { backgroundColor: t.surfaceHigh, borderColor: t.borderHi }]}>
          <View style={[styles.progressFill, { width: `${Math.max(progressPct, safePoints > 0 ? 4 : 0)}%`, backgroundColor: t.invBg }]} />
        </View>

        <View style={[styles.miniStats, { borderTopColor: t.borderHi }]}>
          <View style={styles.miniStatCell}>
            <Syne size={15} style={{ color: t.text }}>{sessions}</Syne>
            <Sans size={10} color={t.textMute}>Sessions</Sans>
          </View>
          <View style={[styles.miniStatCell, styles.summaryDivider, { borderColor: t.borderHi }]}>
            <Syne size={15} style={{ color: t.text }}>{hostedCount + attendedCount}</Syne>
            <Sans size={10} color={t.textMute}>Outings</Sans>
          </View>
          <View style={styles.miniStatCell}>
            <Syne size={15} style={{ color: t.text }}>{rank > 0 ? `#${rank}` : '—'}</Syne>
            <Sans size={10} color={t.textMute}>{city || 'City Rank'}</Sans>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => setModalOpen(true)}
          style={[styles.rankFooter, { borderTopColor: t.borderHi, backgroundColor: t.surface }]}
        >
          <Sans size={13} weight="700" color={t.text}>
            View XP & Badges
          </Sans>
          <Svg width={16} height={16} viewBox="0 0 24 24" accessible={false}>
            <Path
              d="M5 12h14m-5-5l5 5-5 5"
              fill="none"
              stroke={t.text}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </Pressable>
      </View>

      <View style={styles.milestoneHeader}>
        <Syne size={15} style={{ color: t.text }}>
          Milestones & Badges
        </Syne>
        <View style={[styles.unlockedPill, { backgroundColor: t.invBg }]}>
          <Sans size={11} weight="700" color={t.inv}>
            {unlockedCount}/{milestones.length} unlocked
          </Sans>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.milestoneList}>
        {milestones.map(item => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            onPress={() => setModalOpen(true)}
            style={[
              styles.milestoneCard,
              {
                backgroundColor: t.surface,
                borderColor: t.borderHi,
                opacity: item.unlocked ? 1 : 0.65,
              },
            ]}
          >
            <View
              style={[
                styles.milestoneIcon,
                {
                  backgroundColor: item.unlocked ? t.invBg : t.surface,
                  borderColor: t.borderHi,
                },
              ]}
            >
              <MilestoneIcon kind={item.icon} color={item.unlocked ? t.inv : t.textMute} />
            </View>
            <Sans size={13} weight="700" color={t.text} numberOfLines={1}>
              {item.title}
            </Sans>
            <Sans size={11} color={t.textMute} numberOfLines={1}>
              {item.subtitle}
            </Sans>
          </Pressable>
        ))}
      </ScrollView>

      <Modal visible={modalOpen} animationType="none" onRequestClose={() => setModalOpen(false)}>
        <View style={[styles.modalPage, { backgroundColor: t.bg }]}>
          <Header title="XP & Badges" back onBack={() => setModalOpen(false)} showNotification={false} />
          <ScrollView contentContainerStyle={styles.modalBody}>
            <View style={[styles.summaryGrid, { backgroundColor: t.surface, borderColor: t.border }]}>
              <View style={styles.summaryCell}>
                <Syne size={18} style={{ color: t.text }}>{sessions}</Syne>
                <Sans size={11} color={t.textMute}>Sessions</Sans>
              </View>
              <View style={[styles.summaryCell, styles.summaryDivider, { borderColor: t.border }]}>
                <Syne size={18} style={{ color: t.text }}>{streak}</Syne>
                <Sans size={11} color={t.textMute}>Streak</Sans>
              </View>
              <View style={styles.summaryCell}>
                <Syne size={18} style={{ color: t.text }}>{rank > 0 ? `#${rank}` : '—'}</Syne>
                <Sans size={11} color={t.textMute}>{city || 'City Rank'}</Sans>
              </View>
            </View>

            <Syne size={15} style={{ color: t.text }}>All Milestones</Syne>
            <View style={styles.modalList}>
              {milestones.map(item => (
                <View
                  key={item.id}
                  style={[
                    styles.modalRow,
                    { backgroundColor: t.surface, borderColor: t.border, opacity: item.unlocked ? 1 : 0.65 },
                  ]}
                >
                  <View style={[styles.milestoneIcon, { backgroundColor: t.surfaceHigh, borderColor: t.border }]}>
                    <MilestoneIcon kind={item.icon} color={item.unlocked ? t.accent : t.textMute} />
                  </View>
                  <View style={styles.modalRowText}>
                    <Sans size={14} weight="700" color={t.text}>{item.title}</Sans>
                    <Sans size={12} color={t.textMute}>{item.subtitle}</Sans>
                  </View>
                  <Sans size={11} weight="700" color={item.unlocked ? t.accent : t.textMute}>
                    {item.unlocked ? 'Unlocked' : 'Locked'}
                  </Sans>
                </View>
              ))}
            </View>

            {recent.length > 0 && (
              <>
                <Syne size={15} style={{ color: t.text }}>Recent XP</Syne>
                <View style={styles.modalList}>
                  {recent.map((entry, idx) => (
                    <View key={`${entry.event}-${idx}`} style={[styles.modalRow, { backgroundColor: t.surface, borderColor: t.border }]}>
                      <View style={styles.modalRowText}>
                        <Sans size={13} weight="600" color={t.text}>{entry.event}</Sans>
                        <Sans size={11} color={t.textMute}>{entry.date}</Sans>
                      </View>
                      <Sans size={13} weight="700" color={t.accent}>+{entry.pts} XP</Sans>
                    </View>
                  ))}
                </View>
              </>
            )}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 18, gap: 14, paddingBottom: 14 },
  rankCard: { borderRadius: 16, borderWidth: 2, borderBottomWidth: 5, overflow: 'hidden' },
  rankTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 10,
  },
  rankTitleWrap: { flex: 1, gap: 2 },
  eyebrow: { letterSpacing: 1.1 },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 8,
    borderWidth: 2,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  xpRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  progressTrack: {
    height: 8,
    borderRadius: 6,
    borderWidth: 1.5,
    marginHorizontal: 16,
    marginBottom: 12,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 4 },
  miniStats: {
    flexDirection: 'row',
    borderTopWidth: 2,
    paddingVertical: 10,
  },
  miniStatCell: { flex: 1, alignItems: 'center', gap: 1 },
  rankFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    minHeight: 42,
    borderTopWidth: 2,
  },
  milestoneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  unlockedPill: {
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  milestoneList: { gap: 10, paddingRight: 4 },
  milestoneCard: {
    width: 140,
    borderRadius: 14,
    borderWidth: 2,
    borderBottomWidth: 4,
    padding: 12,
    gap: 6,
  },
  milestoneIcon: {
    width: 34,
    height: 34,
    borderRadius: 8,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  modalPage: { flex: 1 },
  modalBody: { padding: 18, gap: 16, paddingBottom: 40 },
  summaryGrid: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 2,
    borderBottomWidth: 4,
    paddingVertical: 14,
  },
  summaryCell: { flex: 1, alignItems: 'center', gap: 2 },
  summaryDivider: { borderLeftWidth: 2, borderRightWidth: 2 },
  modalList: { gap: 8 },
  modalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 12,
    borderWidth: 2,
    padding: 12,
  },
  modalRowText: { flex: 1, gap: 2 },
});
