import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { NeoBtn } from '../../components/NeoBtn.tsx';
import { NeoInput } from '../../components/NeoInput.tsx';
import { Sans, Syne } from '../../components/Wordmark.tsx';
import { createPasswordRecovery } from '../../features/auth/passwordRecovery.ts';
import { Validation } from '../../lib/validation.ts';
import { useTheme } from '../../theme/ThemeContext.tsx';

type Step = 'email' | 'code' | 'password' | 'done';

export function PasswordRecoveryScreen({ initialEmail, onClose }: {
  initialEmail: string; onClose: (email: string) => void;
}) {
  const { t } = useTheme();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [canResend, setCanResend] = useState(true);
  const resendTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const client = useRef<ReturnType<typeof createPasswordRecovery> | null>(null);
  const pending = useRef(false);
  const normalized = email.trim().toLowerCase();

  useEffect(() => {
    client.current = createPasswordRecovery();
    return () => {
      if (resendTimer.current !== undefined) clearTimeout(resendTimer.current);
      client.current?.close();
      client.current = null;
    };
  }, []);

  const leave = useCallback(() => {
    if (!pending.current) onClose(normalized);
  }, [normalized, onClose]);
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => { leave(); return true; });
    return () => listener.remove();
  }, [leave]);

  async function submit(resending = false) {
    if (pending.current || !client.current || (resending && !canResend)) return;
    const recovery = client.current;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      if (step === 'email' || resending) {
        const validation = Validation.email(normalized);
        if (!validation.isValid) throw new Error(validation.error!);
        await recovery.request(normalized);
        if (client.current !== recovery) return;
        setCode('');
        setStep('code');
        setCanResend(false);
        if (resendTimer.current !== undefined) clearTimeout(resendTimer.current);
        resendTimer.current = setTimeout(() => setCanResend(true), 60000);
      } else if (step === 'code') {
        if (!/^\d{6}$/.test(code)) throw new Error('Enter the code from your email.');
        await recovery.verify(normalized, code);
        if (client.current !== recovery) return;
        setCode('');
        setStep('password');
      } else if (step === 'password') {
        const validation = Validation.password(password);
        if (!validation.isValid) throw new Error(validation.error!);
        if (password !== confirmation) throw new Error('The passwords don’t match.');
        await recovery.update(password);
        if (client.current !== recovery) return;
        setPassword('');
        setConfirmation('');
        setStep('done');
      }
    } catch (e) {
      if (client.current === recovery) setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      pending.current = false;
      if (client.current === recovery) setBusy(false);
    }
  }

  const title = { email: 'Reset your password.', code: 'Check your email.', password: 'New password.', done: 'Password updated.' }[step];
  const body = {
    email: 'Enter the email you use for Outing.',
    code: 'If ' + normalized + ' is linked to an Outing account, check your inbox and spam for a six-digit code. If you just requested one, use the latest code.',
    password: 'Use a new password with upper and lowercase letters, a number and a symbol.',
    done: 'Log in with your new password.',
  }[step];
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 24, paddingTop: 48, gap: 14 }}>
        {step !== 'done' && <Pressable accessibilityRole="button" disabled={busy} onPress={leave} style={{ alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 8, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, borderRadius: 8, backgroundColor: t.surface }}>
          <Sans size={13} weight="700" color={t.text}>← Back to login</Sans>
        </Pressable>}
        <Syne size={32} style={{ color: t.text }}>{title}</Syne>
        <Sans size={14} color={t.textMute} style={{ lineHeight: 23, marginBottom: 8 }}>{body}</Sans>
        {step === 'email' && <NeoInput value={email} onChangeText={setEmail} placeholder="Email address" editable={!busy} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />}
        {step === 'code' && <NeoInput value={code} onChangeText={setCode} placeholder="Reset code" editable={!busy} keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} />}
        {step === 'password' && <>
          <NeoInput value={password} onChangeText={setPassword} placeholder="New password" editable={!busy} secureTextEntry autoComplete="new-password" />
          <NeoInput value={confirmation} onChangeText={setConfirmation} placeholder="Confirm new password" editable={!busy} secureTextEntry autoComplete="new-password" />
        </>}
        {!!error && <View accessibilityRole="alert" style={{ borderWidth: 2, borderColor: t.danger, borderRadius: 10, padding: 10, backgroundColor: t.surface }}><Sans size={13} weight="600" color={t.danger}>{error}</Sans></View>}
        <NeoBtn full invert disabled={busy} onPress={step === 'done' ? leave : () => { void submit(); }}>
          {busy ? 'Please wait…' : { email: 'Send reset code', code: 'Verify code', password: 'Save password', done: 'Back to login' }[step]}
        </NeoBtn>
        {step === 'email' && <Pressable accessibilityRole="button" disabled={busy} onPress={() => {
          if (!Validation.email(normalized).isValid) { setError('Enter your email address first.'); return; }
          setError('');
          setStep('code');
        }} style={{ alignSelf: 'center', padding: 8 }}>
          <Sans size={14} weight="700" color={t.text}>I already have a code</Sans>
        </Pressable>}
        {step === 'code' && <Pressable accessibilityRole="button" disabled={busy || !canResend} onPress={() => { void submit(true); }} style={{ alignSelf: 'center', padding: 8 }}>
          <Sans size={14} weight="700" color={canResend ? t.text : t.textMute}>{canResend ? 'Resend code' : 'Resend available in a minute'}</Sans>
        </Pressable>}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
