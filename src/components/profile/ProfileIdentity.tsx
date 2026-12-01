import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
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
  children?: React.ReactNode;
}

export function ProfileIdentity({ name, username, city, bio, avatarUrl, initials, activities = [], children }: Props) {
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
        <View style={[styles.avatar, { backgroundColor: t.surfaceHigh }]}>
          {avatarUrl && avatarUrl !== failedImage
            ? <Image source={{uri: avatarUrl}} onError={() => setFailedImage(avatarUrl)} style={StyleSheet.absoluteFill} />
            : avatarUrl ? <Pressable accessibilityRole="button" accessibilityLabel="Retry profile photo" onPress={() => setFailedImage('')} style={styles.avatar}>
                <Syne size={26} style={{color: t.text}}>{fallback}</Syne>
              </Pressable>
            : <Syne size={26} style={{color: t.text}}>{fallback}</Syne>}
        </View>
        <View style={styles.names}>
          <Syne size={26} style={{color: t.text}}>{name}</Syne>
          {!!username && <Sans size={14} color={t.textSub}>@{username}</Sans>}
          {!!city && <Sans size={13} color={t.textMute}>{city}</Sans>}
        </View>
      </View>
      {!!bio && <Sans size={15} color={t.text} style={{lineHeight: 22}}>{bio}</Sans>}
      {interests.length > 0 && <View style={styles.tags}>
        {displayed.map(item => <View key={item.id} style={[styles.tag, {backgroundColor: t.surfaceHigh}]}>
          <Sans size={12} color={t.textSub}>{item.label}</Sans>
        </View>)}
        {interests.length > 4 && <Pressable accessibilityRole="button" accessibilityState={{expanded}} hitSlop={5}
          accessibilityLabel={expanded ? 'Show fewer interests' : 'Show all interests'}
          onPress={() => setExpanded(!expanded)} style={styles.tag}>
          <Sans size={12} weight="700" color={t.text}>{expanded ? 'Show less' : '+' + (interests.length - displayed.length)}</Sans>
        </Pressable>}
      </View>}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  identity: {paddingHorizontal: 20, paddingVertical: 18, gap: 14},
  heading: {flexDirection: 'row', alignItems: 'center', gap: 16},
  names: {flex: 1, gap: 3},
  avatar: {height: 72, width: 72, borderRadius: 36, overflow: 'hidden', alignItems: 'center', justifyContent: 'center'},
  tags: {flexDirection: 'row', flexWrap: 'wrap', gap: 6},
  tag: {paddingHorizontal: 11, minHeight: 30, borderRadius: 15, justifyContent: 'center'},
});
