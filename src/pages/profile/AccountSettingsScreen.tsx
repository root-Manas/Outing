import React, {useCallback, useRef, useState} from 'react';
import {Linking, ScrollView, View} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {parsePhoneNumberFromString} from 'libphonenumber-js/min';
import {LoadingPlaceholder} from '../../components/LoadingPlaceholder.tsx';
import {Header} from '../../components/Header.tsx';
import {Sans} from '../../components/Wordmark.tsx';
import {useTheme} from '../../theme/ThemeContext.tsx';
import {useAppStore} from '../../store/appStore.ts';
import {supabase} from '../../lib/supabaseClient.ts';
import {Validation} from '../../lib/validation.ts';
import {changeAccountCredential, sendPasswordChangeCode} from '../../features/profile/accountCredentials.ts';
import {getProfilePrivacy, setProfilePrivacy} from '../../features/profile/userSettings.ts';
import {readRecommendationPreferences, setRecommendationPreferences} from '../../features/outings/recommendationPreferences.ts';
import {applySocialAction} from '../../features/people/socialService.ts';
import {invitePhoneContact} from '../../features/people/contactInvitation.ts';
import {writeProfileEdits} from '../../features/people/profileService.ts';
import {checkDeviceEnrollment, setPushEnabled, signOutDevice} from '../../features/notifications/pushRegistration.ts';
import {SettingsRow, SettingsField, SettingsSectionHeader} from './SettingsControls.tsx';

const sections = {
  details: 'Personal details', email: 'Change email', password: 'Change password',
  privacy: 'Profile visibility', discovery: 'Personalized discovery', blocks: 'Blocked accounts',
  deletion: 'Request account deletion', signout: 'Sign out',
};
type Section = keyof typeof sections;
type BlockedAccount = {user_id: string; display_name: string; username: string | null};

async function blockedPage(after: string | null): Promise<BlockedAccount[]> {
  const {data, error} = await supabase.rpc('get_my_blocked_profiles_v1', {p_after: after});
  if (error || !Array.isArray(data)) throw new Error('Could not load blocked accounts.');
  return data;
}

export function AccountSettingsScreen({navigation, route}: any) {
  const owner = useAppStore(s => s.session?.user.id);
  const section: Section | undefined = route.params?.section;
  const [reload, setReload] = useState(0);
  if (!owner) return null;
  return <AccountSettings key={JSON.stringify([owner, section, reload])} owner={owner} section={section} navigation={navigation} retry={() => setReload(n => n+1)}/>;
}

function AccountSettings({navigation, owner, section, retry}: {navigation: any; owner: string; section?: Section; retry: () => void}) {
  const {t, preference} = useTheme();
  const profile = useAppStore(s => s.profile);
  const email = useAppStore(s => s.session?.user.email);
  const [phone, setPhone] = useState(profile.mobile || '');
  const [age, setAge] = useState(profile.age ? String(profile.age) : '');
  const [gender, setGender] = useState(profile.gender || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [value, setValue] = useState('');
  const [confirm, setConfirm] = useState('');
  const [nonce, setNonce] = useState<string | null>(null);
  const [setting, setSetting] = useState<boolean | undefined>();
  const [overviewPrivacy, setOverviewPrivacy] = useState<boolean | undefined>();
  const [discoveryOn, setDiscoveryOn] = useState(false);
  const [pushStatus, setPushStatus] = useState<'on' | 'off' | 'blocked'>('off');
  const [blocked, setBlocked] = useState<BlockedAccount[]>([]);
  const [after, setAfter] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const locked = useRef(false);
  const mounted = useRef(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    mounted.current = true;
    setLoaded(false); setMessage('');
    async function load() {
      if (!section) {
        const [priv, rec, push] = await Promise.all([
          getProfilePrivacy(owner).catch(() => undefined),
          readRecommendationPreferences(owner).catch(() => undefined),
          checkDeviceEnrollment(owner).catch(() => 'off' as const),
        ]);
        if (active) {
          if (priv !== undefined) setOverviewPrivacy(priv);
          if (rec !== undefined) setDiscoveryOn(rec.enabled);
          setPushStatus(push);
        }
      } else if (section === 'privacy' || section === 'discovery') {
        const enabled = section === 'privacy' ? await getProfilePrivacy(owner) : (await readRecommendationPreferences(owner)).enabled;
        if (active) setSetting(enabled);
      } else if (section === 'blocks') {
        const rows = await blockedPage(null);
        if (active) { setBlocked(rows); setAfter(rows.length === 20 ? rows[19].user_id : null); }
      } else if (section === 'deletion') {
        const {data, error} = await supabase.rpc('get_my_account_deletion_request_v1');
        if (error) throw error;
        if (active) setReceipt(data);
      }
      if (active) setLoaded(true);
    }
    void load().catch(() => { if (active) setMessage('Could not load this setting. Try again.'); });
    return () => {active = false; mounted.current = false;};
  }, [owner, section]));
  async function run(operation: () => Promise<string | void>) {
    if (locked.current || owner !== useAppStore.getState().session?.user.id) return;
    locked.current = true; setBusy(true); setMessage('');
    try {
      const notice = await operation();
      if (mounted.current && notice) setMessage(notice);
    } catch (e) {
      if (mounted.current) setMessage(e instanceof Error ? e.message : 'Could not save your changes. Try again.');
    } finally { locked.current = false; if (mounted.current) setBusy(false); }
  }
  const action = (label: string, operation: () => Promise<string | void>, danger = false) =>
    <SettingsRow label={label} disabled={busy} danger={danger} action={() => void run(operation)}/>;
  const link = (destination: Section, detail?: string) => <SettingsRow label={sections[destination]} detail={detail}
    action={() => navigation.push('AccountSettings', {section: destination})}/>;
  const caption = (text: string) => <Sans size={14} color={t.textSub}>{text}</Sans>;
  async function saveDetails() {
    const patch: Partial<typeof profile> = {};
    if (phone.trim() !== (profile.mobile || '')) {
      const normalized = parsePhoneNumberFromString(phone.trim());
      if (!normalized?.isValid()) throw new Error('Enter a valid phone number including the country code.');
      patch.mobile = normalized.number;
    }
    if (age !== String(profile.age || '')) {
      const error = Validation.age(age).error;
      if (error) throw new Error(error);
      patch.age = Number(age);
    }
    if (gender && gender !== profile.gender) patch.gender = gender;
    if (Object.keys(patch).length) {
      const error = await writeProfileEdits(owner, patch);
      if (error) throw new Error(error);
    }
    return 'Personal details saved.';
  }
  const appearanceLabel = preference[0].toUpperCase() + preference.slice(1);
  return <View style={{flex:1, backgroundColor:t.bg}}>
    <Header title={section ? sections[section] : 'Settings'} back onBack={() => navigation.goBack()} showNotification={false}/>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{paddingHorizontal:20, paddingTop:8, paddingBottom:64}}>
      {!section && <>
        <SettingsSectionHeader title="Account" />
        <SettingsRow label="Personal details" detail="Phone, age, gender" action={() => navigation.push('AccountSettings', {section: 'details'})} />
        {link('email', email)}
        {link('password')}

        <SettingsSectionHeader title="Privacy & Discovery" />
        <SettingsRow
          label="Profile visibility"
          badge={overviewPrivacy === undefined ? undefined : overviewPrivacy ? 'Private' : 'Public'}
          action={() => navigation.push('AccountSettings', {section: 'privacy'})}
        />
        <SettingsRow
          label="Personalized discovery"
          detail="Tailor nearby outings to your activity preferences"
          action={() => {}}
          toggle={{
            value: discoveryOn,
            disabled: busy,
            onValueChange: (next) => {
              setDiscoveryOn(next);
              void run(async () => {
                try {
                  await setRecommendationPreferences(owner, next);
                } catch (e) {
                  if (mounted.current) setDiscoveryOn(!next);
                  throw e;
                }
              });
            },
          }}
        />
        {link('blocks')}

        <SettingsSectionHeader title="App Preferences" />
        <SettingsRow label="Appearance" valueLabel={appearanceLabel} action={() => navigation.navigate('DevicePreferences')} />
        <SettingsRow
          label="Notifications"
          detail={pushStatus === 'blocked' ? 'Blocked in system settings' : 'Push alerts for approvals, chats & reminders'}
          action={() => {}}
          toggle={{
            value: pushStatus === 'on',
            disabled: busy,
            onValueChange: (next) => {
              if (pushStatus === 'blocked') {
                void run(() => Linking.openSettings());
                return;
              }
              setPushStatus(next ? 'on' : 'off');
              void run(async () => {
                try {
                  await setPushEnabled(owner, next);
                } catch (e) {
                  if (mounted.current) setPushStatus(next ? 'off' : 'on');
                  throw e;
                }
              });
            },
          }}
        />
        <SettingsRow label="System permissions" detail="Camera, Location, Notifications" action={() => void run(Linking.openSettings)} />

        <SettingsSectionHeader title="Support & Community" />
        <SettingsRow label="Invite a contact" action={() => void run(async () => { await invitePhoneContact(); })} />
        <SettingsRow label="Report an issue" action={() => navigation.navigate('Report', {kind: 'issue'})} />

        <View style={{marginTop: 18}}>
          <SettingsRow label="Sign out" action={() => navigation.push('AccountSettings', {section: 'signout'})} />
          <SettingsRow label="Request account deletion" danger action={() => navigation.push('AccountSettings', {section: 'deletion'})} />
        </View>

        <View style={{alignItems: 'center', paddingTop: 28, paddingBottom: 12}}>
          <Sans size={12} color={t.textMute}>Outing. v1.1.5</Sans>
        </View>
      </>}
      {section === 'details' && <>
        <SettingsField label="Phone with country code" keyboardType="phone-pad" value={phone} onChangeText={setPhone}/>
        <SettingsField label="Age" keyboardType="number-pad" maxLength={3} value={age} onChangeText={setAge}/>
        {caption('Gender')}
        {['male','female','other'].map(g => <SettingsRow key={g} label={g[0].toUpperCase()+g.slice(1)}
          selected={gender===g} action={() => setGender(g)}/>)}
        {action('Save details', saveDetails)}
      </>}
      {(section === 'email' || section === 'password') && <>
        {section === 'email' && email ? caption(email) : null}
        <SettingsField label="Current password" secureTextEntry value={currentPassword} onChangeText={setCurrentPassword}/>
        <SettingsField label={section === 'email' ? 'New email' : 'New password'} secureTextEntry={section === 'password'}
          keyboardType={section === 'email' ? 'email-address' : 'default'} value={value} onChangeText={setValue}/>
        {section === 'password' && <SettingsField label="Confirm new password" secureTextEntry value={confirm} onChangeText={setConfirm}/>}
        {section === 'password' && nonce !== null && <>
          <SettingsField label="Verification code" keyboardType="number-pad" value={nonce} onChangeText={setNonce}/>
          {action('Resend verification code', async () => {await sendPasswordChangeCode(owner); return 'Check your inbox for the verification code.';})}
        </>}
        {action(section === 'email' ? 'Request email change' : 'Update password', async () => {
          if (section === 'password' && value !== confirm) throw new Error('The new passwords do not match.');
          if (section === 'password' && nonce !== null && !nonce.trim()) throw new Error('Enter the verification code sent to your email.');
          const status = await changeAccountCredential(owner, section, currentPassword, value, nonce?.trim());
          if (status === 'needs-code') {
            setNonce('');
            return 'Check your inbox for the verification code.';
          }
          setNonce(null);
          setCurrentPassword(''); setValue(''); setConfirm('');
          return section === 'email' ? 'Check your inboxes for the email change confirmation.' : 'Password updated.';
        })}
      </>}
      {section === 'privacy' && loaded && <>
        {caption(setting ? 'Your profile is hidden from people search and profile lookups.' : 'Other members can find and open your profile.')}
        {action(setting ? 'Show profile' : 'Hide profile', async () => {
          await setProfilePrivacy(owner, !setting); setSetting(!setting);
        })}
      </>}
      {section === 'discovery' && loaded && <>
        {caption(setting ? 'Personalized discovery is on. Turning it off clears your learned activity preferences.' :
          'Allow Outing to learn activity preferences from likes, comments, saves, shares, outing views and RSVPs. Discovery may use an approximate city from your internet connection when location is unavailable.')}
        {action(setting ? 'Turn off and clear preferences' : 'Turn on personalized discovery', async () => {
          await setRecommendationPreferences(owner, !setting); setSetting(!setting);
        })}
      </>}
      {section === 'blocks' && loaded && <>
        {!blocked.length && caption('No blocked accounts.')}
        {blocked.map(person => <SettingsRow key={person.user_id} label={'Unblock ' + person.display_name} detail={person.username ? '@'+person.username : undefined}
          disabled={busy} action={() => void run(async () => {
            if (!await applySocialAction(owner, person.user_id, 'unblock')) throw new Error('Could not unblock this account.');
            setBlocked(rows => rows.filter(row => row.user_id !== person.user_id));
          })}/>)}
        {after && action('Show more accounts', async () => {
          const rows = await blockedPage(after);
          setBlocked(prev => [...prev, ...rows]); setAfter(rows.length===20 ? rows[19].user_id : null);
        })}
      </>}
      {section === 'deletion' && loaded && (receipt ? caption('Deletion request #'+receipt+' is with the support team. Your account is still active.') : <>
        {caption('Send a private request to the support team to delete your account and associated data. Your account stays active while the request is reviewed.')}
        {action('Send deletion request', async () => {
          const {data, error} = await supabase.rpc('request_my_account_deletion_v1');
          if (error || !data) throw new Error('Could not submit your request. Try again.');
          setReceipt(data);
        }, true)}
      </>)}
      {section === 'signout' && <>
        {caption('Sign out of Outing on this device?')}
        {action('Sign out of this device', async () => { await signOutDevice(owner); }, true)}
      </>}
      {message ? <Sans accessibilityLiveRegion="polite" size={14} color={t.text}>{message}</Sans> : null}
      {!loaded && section && ['blocks','privacy','discovery','deletion'].includes(section) && !message &&
        <LoadingPlaceholder variant="settings" label="Loading settings"/>}
      {!loaded && message ? <SettingsRow label="Retry" action={retry}/> : null}
    </ScrollView>
  </View>;
}
