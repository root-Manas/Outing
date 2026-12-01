import React, {useCallback, useState} from 'react';
import {AppState, Linking, ScrollView, View} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {Header} from '../../components/Header.tsx';
import {Sans} from '../../components/Wordmark.tsx';
import {useTheme, type AppearancePreference} from '../../theme/ThemeContext.tsx';
import {useAppStore} from '../../store/appStore.ts';
import {checkDeviceEnrollment, setPushEnabled} from '../../features/notifications/pushRegistration.ts';
import {invitePhoneContact} from '../../features/people/contactInvitation.ts';
import {shareContent} from '../../features/people/shareContent.ts';
import {SettingsRow} from './SettingsControls.tsx';

export function DevicePreferencesScreen({navigation}: any) {
  const {t, preference, setPreference} = useTheme();
  const owner = useAppStore(s => s.session?.user?.id);
  const [status, setStatus] = useState<'on'|'off'|'blocked'|undefined>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    async function check() {
      if (!owner) return;
      try {
        const found = await checkDeviceEnrollment(owner);
        if (active) setStatus(found);
      } catch { if (active) setMessage('Could not check notifications. Tap to retry.'); }
    }
    setStatus(undefined);
    void check();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void check(); });
    return () => { active = false; subscription.remove(); };
  }, [owner]));
  async function run(operation: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true); setMessage('');
    try { await operation(); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Please try again.'); }
    finally { setBusy(false); }
  }
  async function push() {
    if (!owner) return;
    if (status === undefined) { setStatus(await checkDeviceEnrollment(owner)); return; }
    if (status === 'blocked') { await Linking.openSettings(); return; }
    await setPushEnabled(owner, status === 'off');
    setStatus(status === 'off' ? 'on' : 'off');
  }
  return <View style={{flex:1,backgroundColor:t.bg}}>
    <Header title="App preferences" back onBack={() => navigation.goBack()} showNotification={false}/>
    <ScrollView contentContainerStyle={{padding:20, gap:8, paddingBottom:60}}>
      <Sans size={13} weight="700" color={t.textMute}>Appearance</Sans>
      {(['system','light','dark'] as AppearancePreference[]).map(mode => <SettingsRow key={mode} label={mode[0].toUpperCase()+mode.slice(1)}
        selected={preference===mode} action={() => setPreference(mode)}/>)}
      <SettingsRow label="Notifications on this device" detail={status === 'blocked' ? 'Blocked in system settings' : status === 'on' ? 'On' : status === 'off' ? 'Off' : 'Check registration'}
        disabled={busy} action={() => void run(push)}/>
      <SettingsRow label="System permissions" action={() => void run(Linking.openSettings)}/>
      <SettingsRow label="Invite a contact" action={() => void run(invitePhoneContact)}/>
      <SettingsRow label="Share invite link" action={() => void run(() => shareContent('invite'))}/>
      <SettingsRow label="Report an issue" action={() => navigation.navigate('Report', {kind:'issue'})}/>
      {message ? <Sans accessibilityLiveRegion="polite" size={13} color={t.text}>{message}</Sans> : null}
    </ScrollView>
  </View>;
}
