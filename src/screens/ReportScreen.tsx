import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Header } from '../components/Header';
import { NeoBtn } from '../components/NeoBtn';
import { Sans, Syne } from '../components/Wordmark';
import { supabase } from '../services/supabaseClient';
import { generateClientRequestId } from '../store/appStore';
import { useTheme } from '../theme/ThemeContext';

export function ReportScreen({ route, navigation }: any) {
  const { kind, target, label } = route.params;
  const issue = kind === 'issue';
  const { t } = useTheme();
  const [category, setCategory] = useState(issue ? 'App issue' : '');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<number | null>(null);
  const [error, setError] = useState('');
  const request = useRef({ key: '', id: '' });
  const sending = useRef(false);
  const valid = !!category && (!(issue || category === 'Other') || !!details.trim());

  async function submit() {
    if (!valid || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError('');
    const key = JSON.stringify([kind, target, category, details.trim()]);
    if (key !== request.current.key) request.current = { key, id: generateClientRequestId() };
    try {
      const result = await supabase.rpc('submit_report_v1', {
        p_request: request.current.id, p_kind: kind, p_target: target || null,
        p_category: category, p_details: details.trim(),
      });
      if (result.error || !result.data) throw result.error;
      setReceipt(result.data);
    } catch (err) {
      const message = (err as { message?: string } | null)?.message;
      setError(message === 'Hourly report limit reached' ? 'You reached the hourly report limit. Try again later.'
        : message === 'Target unavailable' ? 'This item is no longer available.'
        : 'Could not send your report. Your draft is still here.');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return <SafeAreaView edges={['top','bottom']} style={{ flex: 1, backgroundColor: t.bg }}>
    <Header back onBack={() => navigation.goBack()} title={issue ? 'Report an issue' : 'Report ' + kind} />
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 16 }}>
      {receipt ? <>
        <Syne size={24} style={{ color: t.text }}>Report received</Syne>
        <Sans color={t.textSub}>Reference #{receipt}</Sans>
        <NeoBtn onPress={() => navigation.goBack()}>Done</NeoBtn>
      </> : <>
        {!!label && <Syne size={22} style={{ color: t.text }}>{label}</Syne>}
        {!issue && <View style={{ gap: 6 }}>
          {['Safety concern','Spam or scam','Inappropriate content','Other'].map(item =>
            <Pressable key={item} accessibilityRole="radio" accessibilityState={{ checked: category === item }}
              disabled={busy} onPress={() => setCategory(item)}
              style={{ padding: 12, borderWidth: 1, borderRadius: 12, borderColor: category === item ? t.accent : t.border }}>
              <Sans color={t.text}>{item}</Sans>
            </Pressable>)}
        </View>}
        <Sans weight="700" color={t.text}>{issue ? 'What went wrong?' : 'Details'}</Sans>
        <TextInput accessibilityLabel="Report details" multiline editable={!busy} maxLength={2000} value={details}
          onChangeText={setDetails} placeholder={issue || category === 'Other' ? 'Describe what happened' : 'Additional context (optional)'}
          placeholderTextColor={t.textDim} style={{ minHeight: 112, textAlignVertical: 'top', borderWidth: 1,
            borderColor: t.border, borderRadius: 12, color: t.text, padding: 12 }} />
        {!!error && <Sans color={t.danger}>{error}</Sans>}
        <NeoBtn disabled={busy || !valid} onPress={submit}>{busy ? 'Sending…' : 'Send report'}</NeoBtn>
      </>}
    </ScrollView>
  </SafeAreaView>;
}

