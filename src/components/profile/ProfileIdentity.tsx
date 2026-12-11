import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useActivityCatalog } from '../../features/activities/activityService.ts';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { Sans, Syne } from '../Wordmark.tsx';

interface Props {
  name: string;
  username?: string;
  city?: string;
  bio?: string;
  avatarUrl?: string;
  initials?: string;
  activities?: readonly string[];
  levelBadge?: string;
  statsRow?: React.ReactNode;
  children?: React.ReactNode;
}

export function ProfileIdentity({
  name,
  username,
  city,
  bio,
  avatarUrl,
  initials,
  activities = [],
  levelBadge,
  statsRow,
  children,
}: Props) {
  const { t } = useTheme();
  const [failedImage, setFailedImage] = useState('');
  const [expanded, setExpanded] = useState(false);
  const catalog = useActivityCatalog([...activities]);
  const interests = activities.map(id => catalog.find(item => item.id === id)).filter(item => !!item);
  const displayed = expanded ? interests : interests.slice(0, 4);
  const fallback = initials || name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();

  return (
    <View style={styles.identity}>
      <View style={styles.heading}>
        <View style={styles.avatarWrap}>
          <View style={[styles.avatar, { backgroundColor: t.surface, borderColor: t.borderHi }]}>
            {avatarUrl && avatarUrl !== failedImage
              ? <Image source={{uri: avatarUrl}} onError={() => setFailedImage(avatarUrl)} style={StyleSheet.absoluteFill} />
              : avatarUrl ? <Pressable accessibilityRole="button" accessibilityLabel="Retry profile photo" onPress={() => setFailedImage('')} style={styles.avatarFallback}>
                  <Syne size={24} style={{color: t.text}}>{fallback}</Syne>
                </Pressable>
              : <Syne size={24} style={{color: t.text}}>{fallback}</Syne>}
          </View>
          {!!levelBadge && (
            <View style={[styles.levelBadge, { backgroundColor: t.invBg, borderColor: t.borderHi }]}>
              <Sans size={10} weight="700" color={t.inv} style={styles.levelText}>{levelBadge}</Sans>
            </View>
          )}
        </View>
        <View style={styles.names}>
          <Syne size={22} style={{color: t.text}} numberOfLines={1}>{name}</Syne>
          {!!username && <Sans size={14} weight="600" color={t.textMute} numberOfLines={1}>@{username}</Sans>}
          {!!city && (
            <View style={styles.cityRow}>
              <Svg width={13} height={13} viewBox="0 0 24 24" accessible={false}>
                <Path
                  d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z"
                  fill="none"
                  stroke={t.textMute}
                  strokeWidth={1.8}
                />
                <Circle cx={12} cy={11} r={2.2} fill="none" stroke={t.textMute} strokeWidth={1.8} />
              </Svg>
              <Sans size={13} color={t.textMute}>{city}</Sans>
            </View>
          )}
          {statsRow}
        </View>
      </View>
      {!!bio && <Sans size={14} color={t.textSub} style={{lineHeight: 20}}>{bio}</Sans>}
      {interests.length > 0 && <View style={styles.tags}>
        {displayed.map(item => <View key={item.id} style={[styles.tag, {backgroundColor: t.surface, borderColor: t.borderHi}]}>
          <Sans size={12} weight="700" color={t.text}>{item.emoji} {item.label}</Sans>
        </View>)}
        {interests.length > 4 && <Pressable accessibilityRole="button" accessibilityState={{expanded}} hitSlop={5}
          accessibilityLabel={expanded ? 'Show fewer interests' : 'Show all interests'}
          onPress={() => setExpanded(!expanded)} style={[styles.tag, {backgroundColor: t.invBg, borderColor: t.borderHi}]}>
          <Sans size={12} weight="700" color={t.inv}>{expanded ? 'Show less' : '+' + (interests.length - displayed.length)}</Sans>
        </Pressable>}
      </View>}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  identity: {paddingHorizontal: 18, paddingTop: 16, paddingBottom: 12, gap: 12},
  heading: {flexDirection: 'row', alignItems: 'center', gap: 14},
  avatarWrap: {position: 'relative', width: 74, height: 74},
  avatar: {height: 74, width: 74, borderRadius: 14, borderWidth: 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center'},
  avatarFallback: {width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center'},
  levelBadge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 2,
  },
  levelText: {letterSpacing: 0.4},
  names: {flex: 1, gap: 2},
  cityRow: {flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1},
  tags: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  tag: {paddingHorizontal: 10, minHeight: 30, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3, justifyContent: 'center'},
});
