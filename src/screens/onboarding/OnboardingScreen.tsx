import React, { useState, useRef, useEffect } from 'react';
import { View, Text, ScrollView, Pressable, Animated } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { NeoBtn } from '../../components/NeoBtn';
import { ActivityBubblePicker } from '../../components/ActivityBubblePicker';
import { NeoInput } from '../../components/NeoInput';
import { Syne, Sans } from '../../components/Wordmark';
import { SLabel } from '../../components/SLabel';
import { useAppStore } from '../../store/appStore';
import { Validation } from '../../services/validation';

/* ═══════════════════════════════════════════════════════════════════════ */
/*  All-Set Animation                                                     */
/* ═══════════════════════════════════════════════════════════════════════ */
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
          <Syne size={70} style={{ color: t.text, fontFamily: 'Syne_0' }}>Outing.</Syne>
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

/* ═══════════════════════════════════════════════════════════════════════ */
/*  Main Onboarding                                                       */
/*  Flow A (new user): Splash → Name → Signup → Identity → Contact → Act  */
/*  Flow B (returning): Splash → Login → done                             */
/* ═══════════════════════════════════════════════════════════════════════ */
export function OnboardingScreen({ onDone }: { onDone: (data: any) => void }) {
  const { t } = useTheme();
  const [step, setStep] = useState(0);
  const [, setMode] = useState<'signup' | 'login'>('signup');
  const [form, setForm] = useState({
    firstName: '', lastName: '', username: '', email: '', password: '', mobile: '',
    age: '', gender: 'other', city: '',
    discover: 'everyone',
    activities: [] as string[], radius: 10,
  });

  const [allSet, setAllSet] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isCheckingUsername, setIsCheckingUsername] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signUpWithEmailPassword = useAppStore((s) => s.signUpWithEmailPassword);
  const signInWithEmailPassword = useAppStore((s) => s.signInWithEmailPassword);
  const setUsername = useAppStore((s) => s.setUsername);
  const setOnboardingComplete = useAppStore((s) => s.setOnboardingComplete);

  const set = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));
  const next = () => { setError(null); setStep((s) => s + 1); };
  const back = () => setStep((s) => Math.max(0, s - 1));

  const toggleAct = (id: string) =>
    set('activities', form.activities.includes(id) ? form.activities.filter((x) => x !== id) : [...form.activities, id]);

  /* ── Auth handlers ─────────────────────────────── */
  const handleSignUp = async () => {
    const vEmail = Validation.email(form.email);
    const vPass = Validation.password(form.password);
    if (!vEmail.isValid || !vPass.isValid) {
      setError(vEmail.error || vPass.error);
      return;
    }

    setIsSending(true);
    setError(null);
    const { error: signUpErr } = await signUpWithEmailPassword({
      firstName: form.firstName, lastName: form.lastName,
      email: form.email, password: form.password,
    });
    if (signUpErr) { setIsSending(false); setError(signUpErr); return; }

    const { error: signInErr } = await signInWithEmailPassword(form.email, form.password);
    setIsSending(false);
    if (signInErr) { setError(signInErr); return; }
    next();
  };

  const handleLogin = async () => {
    const vEmail = Validation.email(form.email);
    if (!vEmail.isValid) { setError(vEmail.error); return; }
    if (!form.password) { setError('Enter your password.'); return; }

    setIsSending(true);
    setError(null);
    const { error: signInErr } = await signInWithEmailPassword(form.email, form.password);
    setIsSending(false);
    if (signInErr) { setError(signInErr); return; }

    // Returning user — skip onboarding, go straight to app
    setOnboardingComplete(true);
  };

  const handleIdentityContinue = async () => {
    const vAge = Validation.age(form.age);
    if (!vAge.isValid) { setError(vAge.error); return; }

    setIsCheckingUsername(true);
    const { error: uError } = await setUsername(form.username);
    setIsCheckingUsername(false);

    if (uError) { setError(uError); return; }
    next();
  };

  if (allSet) return <AllSetScreen onDone={() => onDone(form)} />;

  /* ── Error banner ──────────────────────────────── */
  const errorBanner = error ? (
    <View style={{ backgroundColor: '#fee2e2', borderWidth: 2, borderColor: '#ef4444', padding: 12, marginBottom: 16 }}>
      <Sans size={12} weight="600" color="#b91c1c">{error}</Sans>
    </View>
  ) : null;

  /* ── Progress bar (signup only, steps 1+) ─────── */
  const TOTAL = 5;
  const progressBar = (
    <View style={{ paddingHorizontal: 18, paddingVertical: 12, backgroundColor: t.bg, borderBottomWidth: 2, borderBottomColor: t.border, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Pressable onPress={back} style={{ backgroundColor: 'transparent', borderWidth: 2, borderColor: t.border, width: 34, height: 34, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: t.text, fontSize: 15 }}>←</Text>
      </Pressable>
      <View style={{ flex: 1, height: 2, backgroundColor: t.border }}>
        <View style={{ width: `${(step / TOTAL) * 100}%`, height: '100%', backgroundColor: t.text }} />
      </View>
      <Sans size={10} color={t.textDim}>{step} of {TOTAL}</Sans>
    </View>
  );

  /* ═══════════════════════════════════════════════════════════════ */
  /*  STEP 0: Splash                                                */
  /* ═══════════════════════════════════════════════════════════════ */
  const renderSplash = () => (
    <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 48 }}>
      <Syne size={64} style={{ color: t.text, marginBottom: 16 }}>Outing.</Syne>
      <View style={{ width: 56, height: 3, backgroundColor: t.text, marginBottom: 24 }} />
      <Sans size={17} weight="400" color={t.textMute} style={{ lineHeight: 30, marginBottom: 48 }}>
        Discover people nearby who share your passion for sport, movement & the outdoors.
      </Sans>
      <NeoBtn full onPress={() => { setMode('signup'); next(); }}>Get Started</NeoBtn>
      <View style={{ height: 14 }} />
      <Pressable onPress={() => { setMode('login'); setStep(99); }} style={{ alignItems: 'center', paddingVertical: 8 }}>
        <Sans size={14} weight="700" color={t.text}>Already have an account? Log in</Sans>
      </Pressable>
      <View style={{ marginTop: 18 }}>
        <Sans size={12} color={t.textDim} style={{ textAlign: 'center' }}>Free to join · Community-first</Sans>
      </View>
    </View>
  );

  /* ═══════════════════════════════════════════════════════════════ */
  /*  LOGIN SCREEN (step 99)                                        */
  /* ═══════════════════════════════════════════════════════════════ */
  const renderLogin = () => {
    const vEmail = Validation.email(form.email);
    return (
      <View style={{ flex: 1, padding: 24, paddingTop: 48 }}>
        <Pressable onPress={() => { setStep(0); setError(null); }} style={{ marginBottom: 24 }}>
          <Sans size={14} color={t.textMute}>← Back</Sans>
        </Pressable>

        <Syne size={32} style={{ color: t.text, marginBottom: 8 }}>Welcome{'\n'}back.</Syne>
        <Sans size={14} color={t.textMute} style={{ marginBottom: 28, lineHeight: 23 }}>Log in with your email and password.</Sans>

        {errorBanner}

        <NeoInput value={form.email} onChangeText={(v) => set('email', v.toLowerCase().trim())} placeholder="Email address" keyboardType="email-address" autoCapitalize="none" />
        <View style={{ height: 14 }} />
        <NeoInput value={form.password} onChangeText={(v) => set('password', v)} placeholder="Password" secureTextEntry />
        <View style={{ height: 24 }} />
        <NeoBtn full onPress={handleLogin} disabled={!vEmail.isValid || !form.password || isSending}>
          {isSending ? 'Signing in...' : 'Log In'}
        </NeoBtn>

        <View style={{ marginTop: 20, alignItems: 'center' }}>
          <Pressable onPress={() => { setMode('signup'); setStep(1); setError(null); }}>
            <Sans size={13} color={t.textMute}>Don't have an account? <Sans size={13} weight="700" color={t.text}>Sign up</Sans></Sans>
          </Pressable>
        </View>
      </View>
    );
  };

  /* ═══════════════════════════════════════════════════════════════ */
  /*  STEP 1: Name                                                  */
  /* ═══════════════════════════════════════════════════════════════ */
  const renderName = () => {
    const vFirst = Validation.name(form.firstName);
    const vLast = Validation.name(form.lastName);
    return (
      <View style={{ padding: 24, paddingTop: 40 }}>
        <Syne size={32} style={{ color: t.text, marginBottom: 8 }}>What shall{'\n'}we call you?</Syne>
        <Sans size={14} color={t.textMute} style={{ marginBottom: 28, lineHeight: 23 }}>This is how you'll appear across Outing.</Sans>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <SLabel>First Name</SLabel>
            <NeoInput value={form.firstName} onChangeText={(v) => set('firstName', v)} placeholder="First" />
          </View>
          <View style={{ flex: 1 }}>
            <SLabel>Last Name</SLabel>
            <NeoInput value={form.lastName} onChangeText={(v) => set('lastName', v)} placeholder="Last" />
          </View>
        </View>
        <View style={{ height: 24 }} />
        <NeoBtn full onPress={next} disabled={!vFirst.isValid || !vLast.isValid}>Continue →</NeoBtn>
      </View>
    );
  };

  /* ═══════════════════════════════════════════════════════════════ */
  /*  STEP 2: Account (Signup)                                      */
  /* ═══════════════════════════════════════════════════════════════ */
  const renderAccount = () => {
    const vEmail = Validation.email(form.email);
    const vPass = Validation.password(form.password);
    return (
      <View style={{ padding: 24, paddingTop: 40 }}>
        <Syne size={32} style={{ color: t.text, marginBottom: 8 }}>Secure your{'\n'}account.</Syne>
        <Sans size={14} color={t.textMute} style={{ marginBottom: 28, lineHeight: 23 }}>Email and password for your Outing account.</Sans>

        {errorBanner}

        <NeoInput value={form.email} onChangeText={(v) => set('email', v.toLowerCase().trim())} placeholder="Email address" keyboardType="email-address" autoCapitalize="none" />
        {form.email.length > 0 && !vEmail.isValid && <Sans size={11} color={t.danger} style={{ marginTop: 6 }}>{vEmail.error}</Sans>}

        <View style={{ height: 16 }} />
        <NeoInput value={form.password} onChangeText={(v) => set('password', v)} placeholder="Create password" secureTextEntry />
        {form.password.length > 0 && !vPass.isValid && <Sans size={11} color={t.danger} style={{ marginTop: 6 }}>{vPass.error}</Sans>}

        <View style={{ height: 24 }} />
        <NeoBtn full onPress={handleSignUp} disabled={!vEmail.isValid || !vPass.isValid || isSending}>
          {isSending ? 'Creating...' : 'Create Account →'}
        </NeoBtn>

        <View style={{ marginTop: 20, alignItems: 'center' }}>
          <Pressable onPress={() => { setMode('login'); setStep(99); setError(null); }}>
            <Sans size={13} color={t.textMute}>Already have an account? <Sans size={13} weight="700" color={t.text}>Log in</Sans></Sans>
          </Pressable>
        </View>
      </View>
    );
  };

  /* ═══════════════════════════════════════════════════════════════ */
  /*  STEP 3: Identity (Username/Age/Gender)                        */
  /* ═══════════════════════════════════════════════════════════════ */
  const renderIdentity = () => {
    const vAge = Validation.age(form.age);
    const isUsernameValid = form.username.length >= 3;
    return (
      <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 40 }}>
        <Syne size={32} style={{ color: t.text, marginBottom: 8 }}>Set up your{'\n'}identity.</Syne>
        <Sans size={14} color={t.textMute} style={{ marginBottom: 28, lineHeight: 23 }}>Let's build your profile.</Sans>

        {errorBanner}

        <SLabel>Username</SLabel>
        <NeoInput value={form.username} onChangeText={(v) => set('username', v.toLowerCase().replace(/[^a-z0-9_]/g, ''))} placeholder="unique_username" autoCapitalize="none" />

        <View style={{ height: 16 }} />
        <SLabel>Age</SLabel>
        <NeoInput value={form.age} onChangeText={(v) => set('age', v.replace(/\D/g, ''))} placeholder="Ex: 24" keyboardType="number-pad" />
        {form.age.length > 0 && !vAge.isValid && <Sans size={11} color={t.danger} style={{ marginTop: 6 }}>{vAge.error}</Sans>}

        <View style={{ height: 16 }} />
        <SLabel>Gender</SLabel>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {['male', 'female', 'other'].map((g) => (
            <Pressable
              key={g}
              onPress={() => set('gender', g)}
              style={{
                paddingHorizontal: 20, paddingVertical: 10,
                backgroundColor: form.gender === g ? t.text : t.surface,
                borderWidth: 2, borderColor: t.border
              }}
            >
              <Sans size={14} weight="600" color={form.gender === g ? t.bg : t.textSub}>{g.charAt(0).toUpperCase() + g.slice(1)}</Sans>
            </Pressable>
          ))}
        </View>

        <View style={{ height: 32 }} />
        <NeoBtn full onPress={handleIdentityContinue} disabled={!isUsernameValid || !vAge.isValid || isCheckingUsername}>
          {isCheckingUsername ? 'Checking...' : 'Continue →'}
        </NeoBtn>
      </ScrollView>
    );
  };

  /* ═══════════════════════════════════════════════════════════════ */
  /*  STEP 4: Contact & Location                                    */
  /* ═══════════════════════════════════════════════════════════════ */
  const renderContactLoc = () => {
    const vPhone = Validation.phone(form.mobile);
    const vCity = Validation.city(form.city);
    return (
      <View style={{ padding: 24, paddingTop: 40 }}>
        <Syne size={32} style={{ color: t.text, marginBottom: 8 }}>Stay connected.</Syne>
        <Sans size={14} color={t.textMute} style={{ marginBottom: 28, lineHeight: 23 }}>Help people find you nearby.</Sans>

        <SLabel>Phone (Optional)</SLabel>
        <NeoInput value={form.mobile} onChangeText={(v) => set('mobile', v.replace(/\D/g, ''))} placeholder="98765 43210" keyboardType="phone-pad" prefix="🇮🇳 +91" />
        {form.mobile.length > 0 && !vPhone.isValid && <Sans size={11} color={t.danger} style={{ marginTop: 6 }}>{vPhone.error}</Sans>}

        <View style={{ height: 16 }} />
        <SLabel>Your City</SLabel>
        <NeoInput value={form.city} onChangeText={(v) => set('city', v)} placeholder="City name (e.g. Pune)" />

        <View style={{ height: 32 }} />
        <NeoBtn full onPress={next} disabled={!vPhone.isValid || !vCity.isValid}>Continue →</NeoBtn>
      </View>
    );
  };

  /* ═══════════════════════════════════════════════════════════════ */
  /*  STEP 5: Activities                                            */
  /* ═══════════════════════════════════════════════════════════════ */
  const renderActivities = () => (
    <View style={{ flex: 1 }}>
      <ActivityBubblePicker selected={form.activities} onToggle={(id) => toggleAct(id)} title="What moves you?" />
      <View style={{ paddingHorizontal: 20, paddingBottom: 20, backgroundColor: t.bg }}>
        <NeoBtn full onPress={() => setAllSet(true)} disabled={form.activities.length === 0}>
          {form.activities.length > 0 ? 'Explore Outing →' : 'Select at least one'}
        </NeoBtn>
      </View>
    </View>
  );

  /* ═══════════════════════════════════════════════════════════════ */
  /*  Router                                                        */
  /* ═══════════════════════════════════════════════════════════════ */
  // Login is a separate flow at step 99
  if (step === 99) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        {renderLogin()}
      </View>
    );
  }

  const steps = [renderSplash, renderName, renderAccount, renderIdentity, renderContactLoc, renderActivities];

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {step > 0 && progressBar}
      {steps[step]()}
    </View>
  );
}

