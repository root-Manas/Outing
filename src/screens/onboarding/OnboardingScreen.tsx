import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, ScrollView, Pressable } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { NeoBtn } from '../../components/NeoBtn';
import { ActivityBubblePicker } from '../../components/ActivityBubblePicker';
import { NeoInput } from '../../components/NeoInput';
import { Syne, Sans } from '../../components/Wordmark';
import { SLabel } from '../../components/SLabel';
import { PermissionGate } from '../../components/PermissionGate';
import { useAppStore } from '../../store/appStore';
import { writeProfileEdits } from '../../services/profileService';
import { Validation } from '../../services/validation';
import { getResolvedCurrentLocation, checkLocationPermissionSilent } from '../../services/locationService';
import { requestLocationPermissionOS } from '../../services/permissionService';
import { CountryCode, getCountries, getCountryCallingCode, parsePhoneNumberFromString } from 'libphonenumber-js/min';

interface CountryOption {
  code: CountryCode;
  label: string;
  dialCode: string;
}

const regionLabel =
  typeof Intl !== 'undefined' && (Intl as any).DisplayNames
    ? new Intl.DisplayNames(['en'], { type: 'region' })
    : null;

const COUNTRY_OPTIONS: CountryOption[] = getCountries()
  .map((code: CountryCode) => ({
    code,
    label: regionLabel?.of(code) || code,
    dialCode: `+${getCountryCallingCode(code)}`,
  }))
  .sort((a: CountryOption, b: CountryOption) => a.label.localeCompare(b.label));

export function OnboardingScreen() {
  const { t } = useTheme();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({
    firstName: '', lastName: '', username: '', email: '', password: '', mobile: '',
    countryCode: 'IN',
    age: '', gender: 'other', city: '',
    latitude: undefined as number | undefined,
    longitude: undefined as number | undefined,
    discover: 'everyone',
    activities: [] as string[], radius: 10,
  });

  const [usernameFeedback, setUsernameFeedback] = useState<{ value: string; available: boolean } | null>(null);
  const [recoverContact, setRecoverContact] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isCheckingUsername, setIsCheckingUsername] = useState(false);
  const [isResolvingLocation, setIsResolvingLocation] = useState(false);
  const [countryDropdownOpen, setCountryDropdownOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [locationGateVisible, setLocationGateVisible] = useState(false);
  const [locationGateSettings, setLocationGateSettings] = useState(false);

  const signUpWithEmailPassword = useAppStore((s) => s.signUpWithEmailPassword);
  const signInWithEmailPassword = useAppStore((s) => s.signInWithEmailPassword);
  const isUsernameAvailable = useAppStore((s) => s.isUsernameAvailable);
  const getProfile = useAppStore((s) => s.getProfile);
  const setOnboardingComplete = useAppStore((s) => s.setOnboardingComplete);
  const shouldShowPermissionPrompt = useAppStore((s) => s.shouldShowPermissionPrompt);
  const setPermissionGranted = useAppStore((s) => s.setPermissionGranted);
  const setPermissionDenied = useAppStore((s) => s.setPermissionDenied);
  const profileCity = useAppStore((s) => s.profile.city);

  const set = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));
  const next = () => { setError(null); setStep((s) => s + 1); };
  const back = () => {
    setError(null);
    setStep(s => s === 3 && useAppStore.getState().session ? 99 : Math.max(0, s - 1));
  };

  const toggleAct = (id: string) =>
    set('activities', form.activities.includes(id) ? form.activities.filter((x) => x !== id) : [...form.activities, id]);

  const selectedCountry = COUNTRY_OPTIONS.find((country) => country.code === form.countryCode) || COUNTRY_OPTIONS.find((country) => country.code === 'IN') || COUNTRY_OPTIONS[0];
  const parsedSignupPhone = form.mobile
    ? parsePhoneNumberFromString(form.mobile, selectedCountry.code as CountryCode)
    : null;
  const isSignupPhoneValid = !!parsedSignupPhone?.isValid();

  const getResumeStepFromProfile = useCallback(() => {
    const profile = getProfile();
    const hasIdentity = !!profile.mobile && !!profile.username && typeof profile.age === 'number' && !!profile.gender;
    const hasLocation = !!profile.city && profile.city.trim().length >= 2;
    const hasInterests = (profile.activities || []).length > 0;
    if (!hasIdentity) return 3;
    if (!hasLocation) return 4;
    if (!hasInterests) return 5;
    return null;
  }, [getProfile]);

  const fetchGpsLocation = useCallback(async () => {
    setIsResolvingLocation(true);
    setLocationError(null);
    try {
      const resolved = await getResolvedCurrentLocation(profileCity);
      setForm((prev) => ({
        ...prev,
        city: resolved.city || prev.city,
        latitude: resolved.latitude,
        longitude: resolved.longitude,
      }));
    } catch (e: any) {
      setLocationError(e?.message || 'Unable to fetch GPS location.');
    } finally {
      setIsResolvingLocation(false);
    }
  }, [profileCity]);

  const handleLocationPermissionFlow = useCallback(async (userRequested = false) => {
    // 1. Check if OS permission is already granted (silent)
    const currentStatus = await checkLocationPermissionSilent();
    if (currentStatus === 'granted') {
      setPermissionGranted('location');
      await fetchGpsLocation();
      return;
    }
    // 2. Check if we should show our pre-prompt gate
    if (userRequested || shouldShowPermissionPrompt('location')) {
      setLocationGateSettings(false);
      setLocationGateVisible(true);
      return;
    }
    // 3. Cooldown not expired — just let the user type manually
  }, [fetchGpsLocation, setPermissionGranted, shouldShowPermissionPrompt]);

  const handleLocationGateAllow = async () => {
    setLocationGateVisible(false);
    const result = await requestLocationPermissionOS();
    if (result === 'granted') {
      setPermissionGranted('location');
      await fetchGpsLocation();
    } else if (result === 'blocked') {
      setPermissionDenied('location');
      setLocationGateSettings(true);
      setLocationGateVisible(true);
    } else {
      setPermissionDenied('location');
    }
  };

  const handleLocationGateDeny = () => {
    setLocationGateVisible(false);
    setPermissionDenied('location');
  };

  useEffect(() => {
    if (step === 4 && (form.latitude == null || form.longitude == null)) {
      void handleLocationPermissionFlow();
    }
  }, [step, form.latitude, form.longitude, handleLocationPermissionFlow]);

  /* ── Auth handlers ─────────────────────────────── */
  const handleSignUp = async () => {
    const vEmail = Validation.email(form.email);
    const vPass = Validation.password(form.password);
    const mobileDigits = form.mobile.replace(/\D/g, '');
    if (!mobileDigits) {
      setError('Please enter your phone number.');
      return;
    }
    if (!isSignupPhoneValid) {
      setError(`Enter a valid phone number for ${selectedCountry.label}.`);
      return;
    }
    if (!vEmail.isValid || !vPass.isValid) {
      setError(vEmail.error || vPass.error);
      return;
    }

    setIsSending(true);
    setError(null);
    const { error: signUpErr, errorCode: signUpCode, signedIn } = await signUpWithEmailPassword({
      firstName: form.firstName, lastName: form.lastName,
      email: form.email, password: form.password, mobile: parsedSignupPhone!.number,
    });
    if (signUpErr) {
      setIsSending(false);
      if (signUpCode === 'EMAIL_ALREADY_REGISTERED') {
        setError('This account already exists. Please log in to continue onboarding.');
        setStep(99);
        return;
      }
      setError(signUpErr);
      return;
    }

    setIsSending(false);
    if (signedIn) next();
    else {
      setStep(99);
      setError('Check your email for a confirmation link, then log in.');
    }
  };

  const resumeProfile = useCallback(() => {
    const resumeStep = getResumeStepFromProfile();
    if (resumeStep === null) {
      setOnboardingComplete(true);
      return;
    }

    setOnboardingComplete(false);
    const profile = getProfile();
    setRecoverContact(!profile.mobile);
    const parsedProfilePhone = profile.mobile ? parsePhoneNumberFromString(profile.mobile) : null;
    setForm((prev) => ({
      ...prev,
      firstName: profile.firstName || prev.firstName,
      lastName: profile.lastName || prev.lastName,
      username: profile.username || prev.username,
      countryCode: parsedProfilePhone?.country || prev.countryCode,
      mobile: parsedProfilePhone?.nationalNumber || profile.mobile?.replace(/\D/g, '') || prev.mobile,
      age: typeof profile.age === 'number' ? String(profile.age) : prev.age,
      gender: profile.gender || prev.gender,
      city: profile.city || prev.city,
      activities: profile.activities?.length ? profile.activities : prev.activities,
    }));
    setStep(resumeStep);
  }, [getProfile, getResumeStepFromProfile, setOnboardingComplete]);

  const restoringOwner = useRef(useAppStore.getState().session?.user.id);
  useEffect(() => {
    if (restoringOwner.current && restoringOwner.current === useAppStore.getState().session?.user.id) {
      restoringOwner.current = undefined;
      resumeProfile();
    }
  }, [resumeProfile]);

  const handleLogin = async () => {
    const vEmail = Validation.email(form.email);
    if (!vEmail.isValid) { setError(vEmail.error); return; }
    if (!form.password) { setError('Enter your password.'); return; }

    setIsSending(true);
    setError(null);
    const { error: signInErr } = await signInWithEmailPassword(form.email, form.password);
    setIsSending(false);
    if (signInErr) { setError(signInErr); return; }

    resumeProfile();
  };

  useEffect(() => {
    const username = form.username;
    if (step !== 3 || !/^[a-z0-9_]{3,20}$/.test(username)) return;
    let active = true;
    const timer = setTimeout(() => {
      void isUsernameAvailable(username).then(({ available, error: lookupError }) => {
        if (active && !lookupError) setUsernameFeedback({ value: username, available });
      }).catch(() => {});
    }, 400);
    return () => { active = false; clearTimeout(timer); };
  }, [form.username, step, isUsernameAvailable]);

  const handleIdentityContinue = async () => {
    const vAge = Validation.age(form.age);
    if (!vAge.isValid) { setError(vAge.error); return; }
    if (recoverContact && !isSignupPhoneValid) { setError("Enter a valid phone number including your country code."); return; }

    setIsCheckingUsername(true);
    const uError = await writeProfileEdits(useAppStore.getState().session?.user?.id || '', {
      username: form.username, age: Number(form.age), gender: form.gender,
      ...(parsedSignupPhone?.number ? { mobile: parsedSignupPhone.number } : {}),
    });
    setIsCheckingUsername(false);

    if (uError) { setError(uError); return; }
    next();
  };

  const saveLocation = async () => {
    setIsSending(true);
    const saveError = await writeProfileEdits(useAppStore.getState().session?.user?.id || '', {
      city: form.city.trim(), latitude: form.latitude, longitude: form.longitude,
    });
    setIsSending(false);
    if (saveError) setError(saveError);
    else next();
  };
  const saveInterests = async () => {
    const owner = useAppStore.getState().session?.user?.id;
    if (!owner || isSending) return;
    setError(null);
    setIsSending(true);
    const saveError = await writeProfileEdits(owner, { activities: form.activities });
    setIsSending(false);
    if (saveError) setError(saveError);
    else setOnboardingComplete(true);
  };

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
      <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={5} disabled={isSending || isCheckingUsername} onPress={back} style={{ backgroundColor: 'transparent', borderWidth: 2, borderColor: t.border, width: 34, height: 34, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 10, height: 10, marginLeft: 4, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: t.text, transform: [{ rotate: '45deg' }] }} />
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
        One more for badminton? A walk before work? Find your people and make a plan nearby.
      </Sans>
      <NeoBtn full onPress={() => { next(); }}>Get Started</NeoBtn>
      <View style={{ height: 14 }} />
      <Pressable onPress={() => { setStep(99); }} style={{ alignItems: 'center', paddingVertical: 8 }}>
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
          <Pressable onPress={() => { setStep(1); setError(null); }}>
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
        <Sans size={14} color={t.textMute} style={{ marginBottom: 28, lineHeight: 23 }}>Email, password, and contact details for your Outing account.</Sans>

        {errorBanner}

        <NeoInput value={form.email} onChangeText={(v) => set('email', v.toLowerCase().trim())} placeholder="Email address" keyboardType="email-address" autoCapitalize="none" />
        {form.email.length > 0 && !vEmail.isValid && <Sans size={11} color={t.danger} style={{ marginTop: 6 }}>{vEmail.error}</Sans>}

        <View style={{ height: 16 }} />
        <NeoInput value={form.password} onChangeText={(v) => set('password', v)} placeholder="Create password" secureTextEntry />
        {form.password.length > 0 && !vPass.isValid && <Sans size={11} color={t.danger} style={{ marginTop: 6 }}>{vPass.error}</Sans>}

        <View style={{ height: 16 }} />
        <SLabel>Phone Number</SLabel>
        <Pressable
          onPress={() => setCountryDropdownOpen((prev) => !prev)}
          style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, paddingHorizontal: 12, paddingVertical: 12, marginBottom: 10 }}
        >
          <Sans size={14} weight="700" color={t.text}>{selectedCountry.label} ({selectedCountry.dialCode})</Sans>
          <Sans size={11} color={t.textDim}>Tap to change country</Sans>
        </Pressable>
        {countryDropdownOpen ? (
          <ScrollView style={{ borderWidth: 2, borderColor: t.border, marginBottom: 10, maxHeight: 220 }}>
            {COUNTRY_OPTIONS.map((country) => (
              <Pressable
                key={country.code}
                onPress={() => {
                  set('countryCode', country.code);
                  setCountryDropdownOpen(false);
                }}
                style={{ backgroundColor: form.countryCode === country.code ? t.surfaceHigh : t.surface, paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: t.border }}
              >
                <Sans size={13} weight="600" color={t.text}>{country.label} ({country.dialCode})</Sans>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        <NeoInput
          value={form.mobile}
          onChangeText={(v) => set('mobile', v.replace(/\D/g, '').slice(0, 15))}
          placeholder="Phone number"
          keyboardType="phone-pad"
          prefix={selectedCountry.dialCode}
        />
        {form.mobile.length > 0 && !isSignupPhoneValid ? (
          <Sans size={11} color={t.danger} style={{ marginTop: 6 }}>
            Enter a valid number for {selectedCountry.label}.
          </Sans>
        ) : null}

        <View style={{ height: 24 }} />
        <NeoBtn full onPress={handleSignUp} disabled={!vEmail.isValid || !vPass.isValid || !isSignupPhoneValid || isSending}>
          {isSending ? 'Creating...' : 'Create Account →'}
        </NeoBtn>

        <View style={{ marginTop: 20, alignItems: 'center' }}>
          <Pressable onPress={() => { setStep(99); setError(null); }}>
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
    const feedback = usernameFeedback?.value === form.username ? usernameFeedback : null;
    const isUsernameValid = /^[a-z0-9_]{3,20}$/.test(form.username) && feedback?.available !== false;
    return (
      <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 40 }}>
        <Syne size={32} style={{ color: t.text, marginBottom: 8 }}>Set up your{'\n'}identity.</Syne>
        <Sans size={14} color={t.textMute} style={{ marginBottom: 28, lineHeight: 23 }}>Let's build your profile.</Sans>

        {errorBanner}

        <SLabel>Username</SLabel>
        <NeoInput value={form.username} onChangeText={(v) => set('username', v.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20))} placeholder="unique_username" autoCapitalize="none" />
        {feedback && <Sans size={12} color={feedback.available ? t.textMute : t.danger}>{feedback.available ? "Username available" : "That username is already taken."}</Sans>}

        <View style={{ height: 16 }} />
        {recoverContact && <>
          <SLabel>Phone number</SLabel>
          <NeoInput value={form.mobile} onChangeText={value => set('mobile', value)} placeholder="+91…" keyboardType="phone-pad" />
          <View style={{ height: 16 }} />
        </>}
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
    const hasCurrentLocation = typeof form.latitude === 'number' && typeof form.longitude === 'number';
    const hasTypedLocation = form.city.trim().length >= 2;
    return (
      <View style={{ padding: 24, paddingTop: 40 }}>
        <Syne size={32} style={{ color: t.text, marginBottom: 8 }}>Where are{'\n'}you based?</Syne>
        <Sans size={14} color={t.textMute} style={{ marginBottom: 28, lineHeight: 23 }}>You can use your live location or enter it manually.</Sans>

        {errorBanner}
        <SLabel>Location</SLabel>
        <NeoInput value={form.city} onChangeText={(v) => set('city', v)} placeholder="City or neighborhood" />
        {hasCurrentLocation ? (
          <Sans size={11} color={t.textDim} style={{ marginTop: 6 }}>
            Device location captured. {hasTypedLocation ? '' : 'Enter your city to continue.'}
          </Sans>
        ) : null}
        {locationError ? <Sans size={11} color={t.danger} style={{ marginTop: 6 }}>{locationError}</Sans> : null}

        <View style={{ height: 12 }} />
        <NeoBtn full onPress={() => { void handleLocationPermissionFlow(true); }} disabled={isResolvingLocation}>
          {isResolvingLocation ? 'Finding your location...' : 'Use Current Location'}
        </NeoBtn>

        <View style={{ height: 14 }} />
        <View style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, paddingHorizontal: 16, paddingVertical: 15 }}>
          <Sans size={12} color={t.textDim}>
            We store both your written location and precise coordinates (when available) for better discovery.
          </Sans>
        </View>

        <View style={{ height: 32 }} />
        <NeoBtn full onPress={saveLocation} disabled={isSending || !hasTypedLocation}>{isSending ? "Saving..." : "Continue →"}</NeoBtn>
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
        {errorBanner}
        <NeoBtn full onPress={saveInterests} disabled={isSending || form.activities.length === 0}>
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
      <PermissionGate
        visible={locationGateVisible}
        type="location"
        settingsMode={locationGateSettings}
        onAllow={handleLocationGateAllow}
        onDeny={handleLocationGateDeny}
      />
    </View>
  );
}

