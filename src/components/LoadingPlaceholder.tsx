import React, { useEffect, useRef } from 'react';
import { Animated, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeContext.tsx';

export type ShimmerVariant = 'outing' | 'feed' | 'profile' | 'list' | 'settings' | 'inline';

const ShimmerBox = Animated?.View ?? View;

export function LoadingPlaceholder({
  label = 'Loading',
  compact,
  variant = 'outing',
  style,
}: {
  label?: string;
  compact?: boolean;
  variant?: ShimmerVariant;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTheme();
  const pulse = useRef(Animated?.Value ? new Animated.Value(0.35) : 0.5).current;

  useEffect(() => {
    if (!Animated?.loop || !Animated?.sequence || !Animated?.timing || typeof pulse === 'number') return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.85, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.35, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  if (compact || variant === 'inline') {
    return (
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityState={{ busy: true }}
        style={[styles.compactWrap, style]}
      >
        <ShimmerBox style={[styles.compactLineWide, { backgroundColor: t.surfaceHigh, borderColor: t.borderHi, opacity: pulse }]} />
        <ShimmerBox style={[styles.compactLineShort, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
      </View>
    );
  }

  if (variant === 'settings') {
    return (
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityState={{ busy: true }}
        style={[styles.settingsWrap, style]}
      >
        <ShimmerBox style={[styles.sectionEyebrow, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
        <View style={[styles.settingsCard, { backgroundColor: t.surface, borderColor: t.borderHi }]}>
          {[0, 1, 2, 3].map(idx => (
            <View
              key={idx}
              style={[
                styles.settingsRow,
                idx < 3 ? { borderBottomWidth: 1, borderBottomColor: t.border } : null,
              ]}
            >
              <View style={styles.listText}>
                <ShimmerBox style={[styles.barTitle, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
                <ShimmerBox style={[styles.barSub, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
              </View>
              <ShimmerBox style={[styles.togglePill, { backgroundColor: t.surfaceHigh, borderColor: t.borderHi, opacity: pulse }]} />
            </View>
          ))}
        </View>
      </View>
    );
  }

  if (variant === 'list') {
    return (
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityState={{ busy: true }}
        style={[styles.listWrap, style]}
      >
        {[0, 1, 2, 3].map(idx => (
          <View key={idx} style={[styles.listRow, { backgroundColor: t.surface, borderColor: t.borderHi }]}>
            <ShimmerBox style={[styles.searchBadge, { backgroundColor: t.surfaceHigh, borderColor: t.borderHi, opacity: pulse }]} />
            <View style={styles.listText}>
              <ShimmerBox style={[styles.listTitle, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
              <ShimmerBox style={[styles.listSub, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
              <ShimmerBox style={[styles.listVenue, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
            </View>
            <ShimmerBox style={[styles.ctaPill, { backgroundColor: t.surfaceHigh, borderColor: t.borderHi, opacity: pulse }]} />
          </View>
        ))}
      </View>
    );
  }

  if (variant === 'profile') {
    return (
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityState={{ busy: true }}
        style={[styles.profileWrap, style]}
      >
        <View style={styles.profileIdentity}>
          <View style={styles.profileHead}>
            <ShimmerBox style={[styles.profileAvatar, { backgroundColor: t.surfaceHigh, borderColor: t.borderHi, opacity: pulse }]} />
            <View style={styles.profileNames}>
              <ShimmerBox style={[styles.profileNameBar, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
              <ShimmerBox style={[styles.barSub, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
              <ShimmerBox style={[styles.profileStatsBar, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
            </View>
          </View>
          <View style={styles.profileTags}>
            <ShimmerBox style={[styles.tagPill, { backgroundColor: t.surfaceHigh, borderColor: t.borderHi, opacity: pulse }]} />
            <ShimmerBox style={[styles.tagPillWide, { backgroundColor: t.surfaceHigh, borderColor: t.borderHi, opacity: pulse }]} />
            <ShimmerBox style={[styles.tagPill, { backgroundColor: t.surfaceHigh, borderColor: t.borderHi, opacity: pulse }]} />
          </View>
        </View>
        <View style={[styles.xpCard, { backgroundColor: t.surface, borderColor: t.borderHi }]}>
          <View style={styles.cardTop}>
            <ShimmerBox style={[styles.barShort, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
            <ShimmerBox style={[styles.barShort, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
          </View>
          <ShimmerBox style={[styles.xpBar, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
          <View style={styles.xpStatsGrid}>
            {[0, 1, 2, 3].map(idx => (
              <ShimmerBox key={idx} style={[styles.xpStatCell, { backgroundColor: t.surfaceHigh, borderColor: t.borderHi, opacity: pulse }]} />
            ))}
          </View>
        </View>
      </View>
    );
  }

  if (variant === 'feed') {
    return (
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityState={{ busy: true }}
        style={[styles.feedWrap, style]}
      >
        {[0, 1].map(idx => (
          <View key={idx} style={[styles.feedCard, { backgroundColor: t.surface, borderColor: t.borderHi }]}>
            <View style={styles.feedHeader}>
              <ShimmerBox style={[styles.feedAvatar, { backgroundColor: t.surfaceHigh, borderColor: t.borderHi, opacity: pulse }]} />
              <View style={styles.listText}>
                <ShimmerBox style={[styles.feedAuthorBar, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
                <ShimmerBox style={[styles.barSub, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
              </View>
            </View>
            <ShimmerBox style={[styles.feedMedia, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
            <View style={styles.feedActions}>
              <ShimmerBox style={[styles.actionPill, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
              <ShimmerBox style={[styles.actionPill, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
              <View style={{ flex: 1 }} />
              <ShimmerBox style={[styles.savePill, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
            </View>
          </View>
        ))}
      </View>
    );
  }

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      style={[styles.outingWrap, style]}
    >
      {[0, 1, 2].map(idx => (
        <View key={idx} style={[styles.outingCard, { backgroundColor: t.surface, borderColor: t.borderHi }]}>
          <View style={styles.outingTopRow}>
            <View style={styles.outingBadgesLeft}>
              <ShimmerBox style={[styles.dateChip, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
              <ShimmerBox style={[styles.timeChip, { backgroundColor: t.surfaceHigh, borderColor: t.borderHi, opacity: pulse }]} />
            </View>
            <ShimmerBox style={[styles.activityChip, { backgroundColor: t.surfaceHigh, borderColor: t.borderHi, opacity: pulse }]} />
          </View>
          <View style={styles.outingBody}>
            <ShimmerBox style={[styles.outingTitleBar, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
            <ShimmerBox style={[styles.outingHostBar, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
            <View style={[styles.venueBox, { backgroundColor: t.surface, borderColor: t.borderHi }]}>
              <View style={styles.venueTextCol}>
                <ShimmerBox style={[styles.venueEyebrow, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
                <ShimmerBox style={[styles.venueLine, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
                <ShimmerBox style={[styles.venueSub, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
              </View>
              <ShimmerBox style={[styles.spotsChip, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
            </View>
          </View>
          <View style={[styles.outingFooter, { borderTopColor: t.borderHi, backgroundColor: t.surface }]}>
            <ShimmerBox style={[styles.barShort, { backgroundColor: t.surfaceHigh, opacity: pulse }]} />
            <View style={styles.outingFooterBtns}>
              <ShimmerBox style={[styles.shareBtnBox, { backgroundColor: t.surfaceHigh, borderColor: t.borderHi, opacity: pulse }]} />
              <ShimmerBox style={[styles.joinBtnBox, { backgroundColor: t.surfaceHigh, borderColor: t.borderHi, opacity: pulse }]} />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles: Record<string, ViewStyle> = {
  compactWrap: { alignSelf: 'stretch', padding: 4, gap: 4 },
  compactLineWide: { height: 6, width: 28, borderRadius: 4, borderWidth: 1 },
  compactLineShort: { height: 5, width: 18, borderRadius: 3 },

  settingsWrap: { alignSelf: 'stretch', padding: 16, gap: 10 },
  sectionEyebrow: { width: 110, height: 12, borderRadius: 4 },
  settingsCard: {
    borderRadius: 16,
    borderWidth: 2,
    borderBottomWidth: 5,
    overflow: 'hidden',
  },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  togglePill: { width: 44, height: 26, borderRadius: 13, borderWidth: 2 },

  listWrap: { alignSelf: 'stretch', gap: 10 },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 2,
    borderBottomWidth: 4,
  },
  searchBadge: { width: 46, height: 46, borderRadius: 10, borderWidth: 2 },
  listText: { flex: 1, gap: 5 },
  listTitle: { width: '68%', height: 17, borderRadius: 5 },
  listSub: { width: '52%', height: 13, borderRadius: 4 },
  listVenue: { width: '38%', height: 12, borderRadius: 4 },
  ctaPill: { width: 74, height: 34, borderRadius: 8, borderWidth: 2 },

  profileWrap: { alignSelf: 'stretch', gap: 12 },
  profileIdentity: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 12, gap: 12 },
  profileHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  profileAvatar: { width: 74, height: 74, borderRadius: 14, borderWidth: 2 },
  profileNames: { flex: 1, gap: 6 },
  profileNameBar: { width: '62%', height: 22, borderRadius: 6 },
  profileStatsBar: { width: '58%', height: 14, borderRadius: 5 },
  profileTags: { flexDirection: 'row', gap: 8 },
  tagPill: { width: 84, height: 30, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3 },
  tagPillWide: { width: 108, height: 30, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3 },
  xpCard: {
    marginHorizontal: 18,
    borderRadius: 16,
    borderWidth: 2,
    borderBottomWidth: 5,
    padding: 16,
    gap: 12,
  },
  xpBar: { width: '100%', height: 10, borderRadius: 5 },
  xpStatsGrid: { flexDirection: 'row', gap: 8 },
  xpStatCell: { flex: 1, height: 52, borderRadius: 10, borderWidth: 2 },

  feedWrap: { alignSelf: 'stretch', gap: 18 },
  feedCard: {
    borderRadius: 16,
    borderWidth: 2,
    borderBottomWidth: 5,
    overflow: 'hidden',
  },
  feedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  feedAvatar: { width: 44, height: 44, borderRadius: 22, borderWidth: 2 },
  feedAuthorBar: { width: '48%', height: 15, borderRadius: 5 },
  feedMedia: { width: '100%', aspectRatio: 1 },
  feedActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  actionPill: { width: 56, height: 26, borderRadius: 6 },
  savePill: { width: 32, height: 26, borderRadius: 6 },

  outingWrap: { alignSelf: 'stretch', gap: 16 },
  outingCard: {
    borderRadius: 16,
    borderWidth: 2,
    borderBottomWidth: 5,
    overflow: 'hidden',
  },
  outingTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 4,
  },
  outingBadgesLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dateChip: { width: 82, height: 24, borderRadius: 6 },
  timeChip: { width: 64, height: 24, borderRadius: 6, borderWidth: 2 },
  activityChip: { width: 92, height: 24, borderRadius: 6, borderWidth: 2 },
  outingBody: { padding: 16, gap: 8 },
  outingTitleBar: { width: '74%', height: 21, borderRadius: 6 },
  outingHostBar: { width: '46%', height: 14, borderRadius: 5 },
  venueBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 2,
  },
  venueTextCol: { flex: 1, gap: 5 },
  venueEyebrow: { width: 42, height: 10, borderRadius: 3 },
  venueLine: { width: '78%', height: 14, borderRadius: 4 },
  venueSub: { width: '52%', height: 12, borderRadius: 4 },
  spotsChip: { width: 78, height: 24, borderRadius: 6 },
  outingFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 2,
  },
  outingFooterBtns: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  shareBtnBox: { width: 62, height: 38, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3.5 },
  joinBtnBox: { width: 86, height: 38, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3.5 },

  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  barTitle: { width: '68%', height: 17, borderRadius: 5 },
  barSub: { width: '44%', height: 12, borderRadius: 4 },
  barShort: { width: 64, height: 14, borderRadius: 4 },
};
