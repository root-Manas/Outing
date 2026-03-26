import React, { useState, useRef, useEffect } from 'react';
import { View, Text, ScrollView, TextInput, Pressable, Animated } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { ACTIVITIES, VERIFY } from '../../data/mock';
import { NeoBtn } from '../../components/NeoBtn';
import { NeoInput } from '../../components/NeoInput';
import { Syne, Sans } from '../../components/Wordmark';
import { SLabel } from '../../components/SLabel';

// ─── All-Set animation screen ───
function AllSetScreen({ onDone }: { onDone: () => void }) {
  const { t } = useTheme();
  const [phase, setPhase] = useState(0);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.82)).current;

  useEffect(() => {
    const timers = [
      setTimeout(() => setPhase(1), 200),
      setTimeout(() => setPhase(2), 900),
      setTimeout(() => setPhase(3), 1700),
      setTimeout(onDone, 3900),
    ];
    return () => timers.forEach(clearTimeout);
  }, [onDone]);

  useEffect(() => {
    if (phase >= 1) {
      Animated.parallel([
        Animated.spring(scaleAnim, { toValue: 1, friction: 5, useNativeDriver: true }),
        Animated.timing(fadeAnim, { toValue: 1, duration: 500, useNativeDriver: true }),
      ]).start();
    }
  }, [fadeAnim, phase, scaleAnim]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}>
      {phase >= 1 && (
        <Animated.View style={{ transform: [{ scale: scaleAnim }], opacity: fadeAnim, marginBottom: 20 }}>
          <Syne size={70} style={{ color: t.text }}>Outing.</Syne>
        </Animated.View>
      )}
      {phase >= 2 && (
        <Sans size={22} weight="400" color={t.textMute}>Let's get you going 😉</Sans>
      )}
      {phase >= 3 && (
        <View style={{ marginTop: 14, alignItems: 'center' }}>
          <View style={{ width: 40, height: 2, backgroundColor: t.border, marginBottom: 10 }} />
          <Sans size={13} color={t.textDim}>Your tribe is out there.</Sans>
        </View>
      )}
    </View>
  );
}

// ─── Main Onboarding ───
export function OnboardingScreen({ onDone }: { onDone: (data: any) => void }) {
  const { t } = useTheme();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({
    name: '', email: '', mobile: '', discover: 'everyone',
    trust: [] as string[], activities: [] as string[], radius: 10,
  });
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState(['', '', '', '', '']);
  const [otpOk, setOtpOk] = useState(false);
  const [allSet, setAllSet] = useState(false);

  const refs = [useRef<TextInput>(null), useRef<TextInput>(null), useRef<TextInput>(null), useRef<TextInput>(null), useRef<TextInput>(null)];

  const set = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));
  const next = () => setStep((s) => s + 1);
  const back = () => setStep((s) => Math.max(0, s - 1));
  const TOTAL = 7;

  const handleOtp = (i: number, val: string) => {
    if (!/^\d?$/.test(val)) return;
    const d = [...otp]; d[i] = val; setOtp(d);
    if (val && i < 4) refs[i + 1].current?.focus();
    if (d.every((x) => x)) { setOtpOk(true); setTimeout(next, 500); }
  };

  const toggleTrust = (id: string) =>
    set('trust', form.trust.includes(id) ? form.trust.filter((x) => x !== id) : [...form.trust, id]);
  const toggleAct = (id: string) =>
    set('activities', form.activities.includes(id) ? form.activities.filter((x) => x !== id) : [...form.activities, id]);

  if (allSet) return <AllSetScreen onDone={() => onDone(form)} />;

  const discoverOpts = [
    { id: 'everyone', label: 'Everyone on Outing',        sub: 'Maximum visibility in your area' },
    { id: 'verified', label: 'Verified members only',     sub: 'Only identity-checked members' },
    { id: 'shared',   label: 'Shared activity interests', sub: 'People who love what you love' },
  ];

  const progressBar = (
    <View style={{ paddingHorizontal: 18, paddingVertical: 12, backgroundColor: t.bg, borderBottomWidth: 2, borderBottomColor: t.border, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Pressable onPress={back} style={{ backgroundColor: 'transparent', borderWidth: 2, borderColor: t.border, width: 34, height: 34, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: t.text, fontSize: 15 }}>←</Text>
      </Pressable>
      <View style={{ flex: 1, height: 2, backgroundColor: t.border }}>
        <View style={{ width: `${(step / TOTAL) * 100}%`, height: '100%', backgroundColor: t.text }} />
      </View>
      <Sans size={10} color={t.textDim}>{step}/{TOTAL}</Sans>
    </View>
  );

  // ─── Step 0: Splash ───
  const renderSplash = () => (
    <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 48 }}>
      <Syne size={64} style={{ color: t.text, marginBottom: 16 }}>Outing.</Syne>
      <View style={{ width: 56, height: 3, backgroundColor: t.text, marginBottom: 24 }} />
      <Sans size={17} weight="400" color={t.textMute} style={{ lineHeight: 30, marginBottom: 48 }}>
        Discover people nearby who share your passion for sport, movement & the outdoors.
      </Sans>
      <NeoBtn full onPress={next}>Begin →</NeoBtn>
      <View style={{ marginTop: 18 }}>
        <Sans size={12} color={t.textDim}>Free to join · Community-first</Sans>
      </View>
    </View>
  );

  // ─── Step 1: Name ───
  const renderName = () => (
    <View style={{ padding: 24, paddingTop: 40 }}>
      <Syne size={32} style={{ color: t.text, marginBottom: 8 }}>What shall{'\n'}we call you?</Syne>
      <Sans size={14} color={t.textMute} style={{ marginBottom: 28, lineHeight: 23 }}>This is how you'll appear across Outing.</Sans>
      <NeoInput value={form.name} onChangeText={(v) => set('name', v)} placeholder="Your full name" />
      <View style={{ height: 20 }} />
      <NeoBtn full onPress={next} disabled={!form.name.trim()}>Continue →</NeoBtn>
    </View>
  );

  // ─── Step 2: Email ───
  const renderEmail = () => (
    <View style={{ padding: 24, paddingTop: 40 }}>
      <Syne size={32} style={{ color: t.text, marginBottom: 8 }}>Where do we{'\n'}reach you?</Syne>
      <Sans size={14} color={t.textMute} style={{ marginBottom: 28, lineHeight: 23 }}>Your email stays private. Used only for account communication.</Sans>
      <NeoInput value={form.email} onChangeText={(v) => set('email', v)} placeholder="you@email.com" keyboardType="email-address" />
      <View style={{ height: 20 }} />
      <NeoBtn full onPress={next} disabled={!form.email.includes('@') || !form.email.includes('.')}>Continue →</NeoBtn>
    </View>
  );

  // ─── Step 3: OTP ───
  const renderOTP = () => (
    <View style={{ padding: 24, paddingTop: 40 }}>
      <Syne size={32} style={{ color: t.text, marginBottom: 8 }}>
        {otpOk ? 'Number verified.' : otpSent ? 'Enter your code.' : 'Verify your number.'}
      </Syne>
      <Sans size={14} color={t.textMute} style={{ marginBottom: 28, lineHeight: 23 }}>
        {otpOk ? "You're all set here." : otpSent ? `Code sent to +91 ${form.mobile}` : "We'll send a one-time code to confirm your identity."}
      </Sans>

      {!otpSent && !otpOk && (
        <>
          <NeoInput value={form.mobile} onChangeText={(v) => set('mobile', v.replace(/\D/g, '').slice(0, 10))} placeholder="98765 43210" keyboardType="phone-pad" prefix="🇮🇳 +91" />
          <View style={{ height: 20 }} />
          <NeoBtn full onPress={() => setOtpSent(true)} disabled={form.mobile.length < 10}>Send OTP →</NeoBtn>
        </>
      )}

      {otpSent && !otpOk && (
        <>
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center', marginBottom: 14 }}>
            {otp.map((d, i) => (
              <TextInput
                key={i}
                ref={refs[i]}
                maxLength={1}
                value={d}
                onChangeText={(v) => handleOtp(i, v)}
                keyboardType="number-pad"
                style={{
                  width: 52, height: 62, textAlign: 'center',
                  backgroundColor: t.surface, borderWidth: 2,
                  borderColor: d ? t.text : t.border,
                  fontFamily: 'Syne_800ExtraBold', fontSize: 26,
                  fontWeight: '800', color: t.text,
                }}
              />
            ))}
          </View>
          <Sans size={12} color={t.textDim} style={{ textAlign: 'center', marginBottom: 14 }}>
            Hint: enter <Text style={{ color: t.text, fontWeight: '700' }}>1 2 3 4 5</Text>
          </Sans>
          <Pressable onPress={() => { setOtpSent(false); setOtp(['', '', '', '', '']); }}>
            <Sans size={13} color={t.textMute} style={{ textDecorationLine: 'underline' }}>Change number</Sans>
          </Pressable>
        </>
      )}

      {otpOk && (
        <>
          <View style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.text, padding: 16, alignItems: 'center', marginBottom: 20, shadowColor: t.text, shadowOffset: { width: 4, height: 4 }, shadowOpacity: 1, shadowRadius: 0, elevation: 4 }}>
            <Sans size={15} weight="600" color={t.success}>✓ Verified successfully</Sans>
          </View>
          <NeoBtn full onPress={next}>Continue →</NeoBtn>
        </>
      )}
    </View>
  );

  // ─── Step 4: Discoverability ───
  const renderDiscover = () => (
    <View style={{ padding: 24, paddingTop: 40 }}>
      <Syne size={32} style={{ color: t.text, marginBottom: 8 }}>Who can{'\n'}find you?</Syne>
      <Sans size={14} color={t.textMute} style={{ marginBottom: 24, lineHeight: 23 }}>Choose how you appear in search and discovery.</Sans>
      <View style={{ borderWidth: 2, borderColor: t.border }}>
        {discoverOpts.map((o, i) => {
          const sel = form.discover === o.id;
          return (
            <Pressable
              key={o.id}
              onPress={() => set('discover', o.id)}
              style={{
                backgroundColor: sel ? t.text : t.surface,
                borderBottomWidth: i < 2 ? 1 : 0,
                borderBottomColor: t.border,
                padding: 16, flexDirection: 'row',
                alignItems: 'center', gap: 14,
              }}
            >
              <View style={{ width: 16, height: 16, borderWidth: 2, borderColor: sel ? t.bg : t.border, backgroundColor: sel ? t.bg : t.surface, alignItems: 'center', justifyContent: 'center' }}>
                {sel && <View style={{ width: 7, height: 7, backgroundColor: t.text }} />}
              </View>
              <View>
                <Sans size={14} weight="600" color={sel ? t.bg : t.text}>{o.label}</Sans>
                <Sans size={12} color={sel ? `${t.bg}99` : t.textDim}>{o.sub}</Sans>
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={{ height: 20 }} />
      <NeoBtn full onPress={next}>Continue →</NeoBtn>
    </View>
  );

  // ─── Step 5: Trust ───
  const renderTrust = () => (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 24, paddingTop: 32 }}>
      <Syne size={30} style={{ color: t.text, marginBottom: 8 }}>Build community trust.</Syne>
      <Sans size={14} color={t.textMute} style={{ marginBottom: 20, lineHeight: 23 }}>Verified members earn a trust badge. Optional — complete anytime.</Sans>

      <SLabel>Government ID</SLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', borderWidth: 2, borderColor: t.border, marginBottom: 18 }}>
        {VERIFY.filter((v) => v.cat === 'gov').map((v, i) => {
          const sel = form.trust.includes(v.id);
          return (
            <Pressable
              key={v.id}
              onPress={() => toggleTrust(v.id)}
              style={{
                width: '50%', backgroundColor: sel ? t.text : t.surface,
                borderBottomWidth: i < 2 ? 1 : 0, borderBottomColor: t.border,
                borderRightWidth: i % 2 === 0 ? 1 : 0, borderRightColor: t.border,
                padding: 15, flexDirection: 'row', alignItems: 'center', gap: 10,
              }}
            >
              <Text style={{ fontSize: 20 }}>{v.icon}</Text>
              <Sans size={13} weight={sel ? '600' : '400'} color={sel ? t.bg : t.textSub}>{v.label}</Sans>
            </Pressable>
          );
        })}
      </View>

      <SLabel>Social Profiles</SLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', borderWidth: 2, borderColor: t.border, marginBottom: 24 }}>
        {VERIFY.filter((v) => v.cat === 'soc').map((v, i) => {
          const sel = form.trust.includes(v.id);
          return (
            <Pressable
              key={v.id}
              onPress={() => toggleTrust(v.id)}
              style={{
                width: '50%', backgroundColor: sel ? t.text : t.surface,
                borderBottomWidth: i < 2 ? 1 : 0, borderBottomColor: t.border,
                borderRightWidth: i % 2 === 0 ? 1 : 0, borderRightColor: t.border,
                padding: 15, flexDirection: 'row', alignItems: 'center', gap: 10,
              }}
            >
              <Text style={{ fontSize: 20 }}>{v.icon}</Text>
              <Sans size={13} weight={sel ? '600' : '400'} color={sel ? t.bg : t.textSub}>{v.label}</Sans>
            </Pressable>
          );
        })}
      </View>

      <NeoBtn full onPress={next}>
        {form.trust.length > 0
          ? `Continue with ${form.trust.length} verification${form.trust.length > 1 ? 's' : ''}`
          : 'Skip for now →'}
      </NeoBtn>
    </ScrollView>
  );

  // ─── Step 6: Activities ───
  const renderActivities = () => (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, paddingTop: 28 }}>
      <Syne size={30} style={{ color: t.text, marginBottom: 8 }}>What moves you?</Syne>
      <Sans size={14} color={t.textMute} style={{ marginBottom: 20, lineHeight: 23 }}>Select everything that excites you.</Sans>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', borderWidth: 2, borderColor: t.border, marginBottom: 22 }}>
        {ACTIVITIES.map((a, i) => {
          const sel = form.activities.includes(a.id);
          const col = i % 3;
          const row = Math.floor(i / 3);
          return (
            <Pressable
              key={a.id}
              onPress={() => toggleAct(a.id)}
              style={{
                width: '33.33%',
                backgroundColor: sel ? t.text : t.surface,
                borderBottomWidth: row < 3 ? 1 : 0, borderBottomColor: t.border,
                borderRightWidth: col < 2 ? 1 : 0, borderRightColor: t.border,
                paddingVertical: 16, paddingHorizontal: 8,
                alignItems: 'center', gap: 5,
              }}
            >
              <Text style={{ fontSize: 24 }}>{a.emoji}</Text>
              <Sans size={11} weight={sel ? '700' : '400'} color={sel ? t.bg : t.textSub}>{a.label}</Sans>
            </Pressable>
          );
        })}
      </View>

      <View style={{ marginBottom: 22 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
          <Sans size={12} color={t.textMute}>Search radius</Sans>
          <Sans size={12} weight="600" color={t.text}>{form.radius} km</Sans>
        </View>
        {/* Slider placeholder — text display */}
        <View style={{ height: 4, backgroundColor: t.border, marginBottom: 8 }}>
          <View style={{ height: '100%', width: `${(form.radius / 50) * 100}%`, backgroundColor: t.text }} />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Pressable onPress={() => set('radius', Math.max(1, form.radius - 5))}>
            <Sans size={12} weight="600" color={t.text}>− 5 km</Sans>
          </Pressable>
          <Pressable onPress={() => set('radius', Math.min(50, form.radius + 5))}>
            <Sans size={12} weight="600" color={t.text}>+ 5 km</Sans>
          </Pressable>
        </View>
      </View>

      <NeoBtn full onPress={() => setAllSet(true)} disabled={form.activities.length === 0}>
        {form.activities.length > 0 ? 'Explore Outing →' : 'Select at least one'}
      </NeoBtn>
    </ScrollView>
  );

  const steps = [renderSplash, renderName, renderEmail, renderOTP, renderDiscover, renderTrust, renderActivities];

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {step > 0 && progressBar}
      {steps[step]()}
    </View>
  );
}
