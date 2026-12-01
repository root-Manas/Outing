import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Svg, { Path } from 'react-native-svg';
import { Header } from '../../components/Header.tsx';
import { Sans } from '../../components/Wordmark.tsx';
import { ProfileContent } from '../../components/profile/ProfileContent.tsx';
import { ProfileIdentity } from '../../components/profile/ProfileIdentity.tsx';
import { shareContent } from '../../features/people/shareContent.ts';
import { useAppStore } from '../../store/appStore.ts';
import { useTheme } from '../../theme/ThemeContext.tsx';

export function MeScreen() {
  const { t } = useTheme();
  const navigation = useNavigation<any>();
  const owner = useAppStore(s => s.session?.user?.id);
  const profile = useAppStore(s => s.profile);
  if (!owner) return null;

  const actions = <View style={styles.actions}>
    <Pressable accessibilityRole="button" onPress={() => navigation.navigate('EditProfile')}
      style={[styles.action, {backgroundColor: t.text}]}><Sans weight="700" color={t.bg}>Edit profile</Sans></Pressable>
    <Pressable accessibilityRole="button" onPress={() => void shareContent('profile', owner, profile.name + ' on Outing')}
      style={[styles.action, {backgroundColor: t.surfaceHigh}]}><Sans weight="700" color={t.text}>Share</Sans></Pressable>
    <Pressable accessibilityRole="button" onPress={() => navigation.navigate('FeedTab', {openComposer: true})}
      style={[styles.action, {backgroundColor: t.surfaceHigh}]}><Sans weight="700" color={t.text}>New post</Sans></Pressable>
  </View>;
  return <View style={[styles.page, {backgroundColor: t.bg}]}>
    <Header wordmark showNotification={false} right={<View style={styles.tools}>
      <Pressable accessibilityLabel="Saved posts" accessibilityRole="button" style={styles.tool}
        onPress={() => navigation.navigate('FeedTab', {openSaved: true})}>
        <Svg width={21} height={21} viewBox="0 0 24 24" accessible={false}>
          <Path d="M6 4h12v17l-6-4-6 4z" fill="none" stroke={t.text} strokeWidth={1.8} strokeLinejoin="round" />
        </Svg>
      </Pressable>
      <Pressable accessibilityLabel="Account settings" accessibilityRole="button" style={styles.tool}
        onPress={() => navigation.navigate('AccountSettings')}><Sans size={14} weight="700" color={t.text}>Settings</Sans></Pressable>
    </View>} />
    <ProfileContent key={owner} owner={owner} viewer={owner}
      header={<ProfileIdentity {...profile}>{actions}</ProfileIdentity>}
      onPost={id => navigation.navigate('SharedItem', {kind: 'post', id})}
      onOuting={id => navigation.navigate('SharedItem', {kind: 'outing', id})}
      onPerson={id => navigation.navigate('UserDetails', {userUid: id})}
      onMyOutings={() => navigation.navigate('MyOutings')} />
  </View>;
}

const styles = StyleSheet.create({
  page: {flex: 1},
  actions: {flexDirection: 'row', gap: 8},
  action: {flex: 1, minHeight: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center'},
  tools: {flexDirection: 'row', alignItems: 'center', gap: 4},
  tool: {minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center'},
});
