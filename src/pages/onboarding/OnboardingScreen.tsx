import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { View, ScrollView, Pressable, Linking, BackHandler, Modal, FlatList, KeyboardAvoidingView, Platform, Keyboard } from 'react-native';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { NeoBtn } from '../../components/NeoBtn.tsx';
import { MapPreviewCard } from '../../components/MapPreviewCard.tsx';
import { ActivityBubblePicker } from '../../components/ActivityBubblePicker.tsx';
import { NeoInput } from '../../components/NeoInput.tsx';
import { Syne, Sans } from '../../components/Wordmark.tsx';
import { SLabel } from '../../components/SLabel.tsx';
import { useAppStore } from '../../store/appStore.ts';
import { writeProfileEdits } from '../../features/people/profileService.ts';
import { PasswordRecoveryScreen } from './PasswordRecoveryScreen.tsx';
import { Validation } from '../../lib/validation.ts';
import { getResolvedCurrentLocation, checkLocationPermissionSilent } from '../../features/outings/locationService.ts';
import { requestLocationPermissionOS } from '../../features/permissions/permissionService.ts';
import type { CountryCode } from 'libphonenumber-js/min';
import { PermissionGate } from '../../components/PermissionGate.tsx';
import { hasSignupDeviceOffer, finishSignupDeviceOffer } from '../../features/auth/signupPermissions.ts';

const phoneTools = () => require('libphonenumber-js/min') as typeof import('libphonenumber-js/min');

interface CountryOption {
  code: CountryCode;
  label: string;
  dialCode: string;
}

let countryOptions: CountryOption[] | undefined;
function getCountryOptions() {
  if (!countryOptions) {
    const { getCountries, getCountryCallingCode } = phoneTools();
    const labels = typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;
    countryOptions = getCountries().map(code => ({
      code, label: labels?.of(code) || code, dialCode: '+' + getCountryCallingCode(code),
    })).sort((a,b) => a.label.localeCompare(b.label));
  }
  return countryOptions;
}

export function OnboardingScreen() {
  const { t } = useTheme();
  const [step, setStep] = useState(0);
  const owner = useAppStore(state => state.session?.user.id);
  const [offerDeviceSetup, setOfferDeviceSetup] = useState(false);
  useEffect(() => {
    if (!owner || step !== 5) return;
    let active = true;
    hasSignupDeviceOffer(owner).then(pending => { if (active) setOfferDeviceSetup(pending); }).catch(() => {});
    return () => { active = false; };
  }, [owner, step]);
  useEffect(() => {
    if (owner && offerDeviceSetup) finishSignupDeviceOffer(owner).catch(() => {});
  }, [owner, offerDeviceSetup]);
  const [recoveringPassword, setRecoveringPassword] = useState(false);
  const [form, setForm] = useState({
    name: '', username: '', email: '', password: '', mobile: '',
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
  const [countrySearch, setCountrySearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const locating = useRef(false);
  const locationResult = useRef<ReturnType<typeof getResolvedCurrentLocation> | null>(null);
  const [locationGateSettings, setLocationGateSettings] = useState(false);

  const signUpWithEmailPassword = useAppStore((s) => s.signUpWithEmailPassword);
  const signInWithEmailPassword = useAppStore((s) => s.signInWithEmailPassword);
  const isUsernameAvailable = useAppStore((s) => s.isUsernameAvailable);
  const getProfile = useAppStore((s) => s.getProfile);
  const setOnboardingComplete = useAppStore((s) => s.setOnboardingComplete);
  const setPermissionGranted = useAppStore((s) => s.setPermissionGranted);
  const setPermissionDenied = useAppStore((s) => s.setPermissionDenied);

  const set = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));
  const next = () => { setError(null); setStep((s) => s + 1); };
  const back = useCallback(() => {
    setError(null);
    setStep(s => s === 99 ? 0 : s === 3 && useAppStore.getState().session ? 99 : Math.max(0, s - 1));
  }, []);

  useEffect(() => {
    if (!step || recoveringPassword) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (countryDropdownOpen) setCountryDropdownOpen(false);
      else if (!isSending && !isCheckingUsername) back();
      return true;
    });
    return () => listener.remove();
  }, [back, countryDropdownOpen, isCheckingUsername, isSending, recoveringPassword, step]);

  const toggleAct = (id: string) =>
    set('activities', form.activities.includes(id) ? form.activities.filter((x) => x !== id) : [...form.activities, id]);

  const filteredCountries = useMemo(() => {
    const query = countrySearch.trim().toLowerCase();
    const options = getCountryOptions();
    if (!query) return options;
    return options.filter(
      (country) =>
        country.label.toLowerCase().includes(query) ||
        country.dialCode.toLowerCase().includes(query) ||
        country.code.toLowerCase().includes(query)
    );
  }, [countrySearch]);

  const selectedCountry: CountryOption = (step === 2 || step === 3) && form.countryCode !== 'IN'
    ? getCountryOptions().find(country => country.code === form.countryCode) || {code:'IN', label:'India', dialCode:'+91'}
    : {code:'IN', label:'India', dialCode:'+91'};
  const parsedSignupPhone = form.mobile && (step === 2 || step === 3)
    ? phoneTools().parsePhoneNumberFromString(form.mobile, selectedCountry.code)
    : null;
  const isSignupPhoneValid = !!parsedSignupPhone?.isValid();

  const getResumeStepFromProfile = useCallback(() => {
    const profile = getProfile();
    const hasIdentity = !!profile.mobile && !!profile.username && typeof profile.age === 'number' && !!profile.gender;
    const hasLocation = (Number.isFinite(profile.latitude) && Number.isFinite(profile.longitude)) || !!profile.city?.trim();
    const hasInterests = (profile.activities || []).length > 0;
    if (!hasIdentity) return 3;
    if (!hasLocation) return 4;
    if (!hasInterests) return 5;
    return null;
  }, [getProfile]);

  const locate = useCallback(async (requestPermission: boolean) => {
    if (locating.current) return;
    locating.current = true;
    setIsResolvingLocation(true);
    setLocationError(null);
    try {
      let status = await checkLocationPermissionSilent();
      if (status !== 'granted' && requestPermission) status = await requestLocationPermissionOS();
      if (status !== 'granted') {
        setLocationGateSettings(status === 'blocked');
        if (requestPermission) {
          setPermissionDenied('location');
          setLocationError('Allow location access to continue.');
        }
        return;
      }
      setPermissionGranted('location');
      setLocationGateSettings(false);
      locationResult.current = getResolvedCurrentLocation(undefined, coords => {
        setForm(prev => ({ ...prev, city: '', ...coords }));
      });
      const fix = await locationResult.current;
      setForm(prev => ({ ...prev, ...fix }));
    } catch {
      setLocationError('No location fix yet. Check that device location is on and retry.');
    } finally {
      locating.current = false;
      setIsResolvingLocation(false);
    }
  }, [setPermissionGranted, setPermissionDenied]);

  useEffect(() => {
    if (step === 4 && form.latitude == null) void locate(false);
  }, [step, form.latitude, locate]);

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
    const [firstName = '', ...restName] = form.name.trim().split(/\s+/);
    const lastName = restName.join(' ');
    const { error: signUpErr, errorCode: signUpCode, signedIn } = await signUpWithEmailPassword({
      firstName, lastName,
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
    if (!signedIn) {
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
    const parsedProfilePhone = profile.mobile ? phoneTools().parsePhoneNumberFromString(profile.mobile) : null;
    setForm((prev) => ({
      ...prev,
      name: profile.name || [profile.firstName, profile.lastName].filter(Boolean).join(' ') || prev.name,
      username: profile.username || prev.username,
      countryCode: parsedProfilePhone?.country || prev.countryCode,
      mobile: parsedProfilePhone?.nationalNumber || profile.mobile?.replace(/\D/g, '') || prev.mobile,
      age: typeof profile.age === 'number' ? String(profile.age) : prev.age,
      gender: profile.gender || prev.gender,
      city: profile.city || prev.city,
      activities: profile.activities,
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
    if (signInErr) setError(signInErr);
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
    if (isSending || !Number.isFinite(form.latitude) || !Number.isFinite(form.longitude)) return;
    const owner = useAppStore.getState().session?.user?.id || '';
    const lookup = locationResult.current;
    setIsSending(true);
    const saveError = await writeProfileEdits(owner, {
      ...(form.city ? { city: form.city.trim() } : {}), latitude: form.latitude, longitude: form.longitude,
    });
    setIsSending(false);
    if (saveError) setError(saveError);
    else {
      next();
      if (!form.city && lookup) void lookup.then(fix => {
        const { profile, session } = useAppStore.getState();
        if (fix.city && session?.user.id === owner && profile.latitude === fix.latitude && profile.longitude === fix.longitude) {
          return writeProfileEdits(owner, { city: fix.city });
        }
      }).catch(() => {});
    }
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

  const errorBanner = error ? (
    <View style={{ backgroundColor: t.surface, borderWidth: 2, borderBottomWidth: 4, borderColor: t.danger, borderRadius: 12, padding: 12, marginBottom: 16 }}>
      <Sans size={12} weight="600" color={t.danger}>{error}</Sans>
    </View>
  ) : null;

  const TOTAL = 5;
  const progressBar = (
    <View style={{ paddingHorizontal: 18, paddingVertical: 12, backgroundColor: t.surface, borderBottomWidth: 2, borderBottomColor: t.borderHi, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={5} disabled={isSending || isCheckingUsername} onPress={back} style={{ backgroundColor: t.surface, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, borderRadius: 8, width: 34, height: 34, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 10, height: 10, marginLeft: 4, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: t.text, transform: [{ rotate: '45deg' }] }} />
      </Pressable>
      <View style={{ flex: 1, height: 6, borderRadius: 4, borderWidth: 1.5, borderColor: t.borderHi, backgroundColor: t.surfaceHigh, overflow: 'hidden' }}>
        <View style={{ width: `${(step / TOTAL) * 100}%`, height: '100%', backgroundColor: t.invBg }} />
      </View>
      <Sans size={11} weight="700" color={t.text}>{step} of {TOTAL}</Sans>
    </View>
  );

  const renderSplash = () => (
    <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 48 }}>
      <Syne size={64} style={{ color: t.text, marginBottom: 16 }}>Outing.</Syne>
      <View style={{ width: 56, height: 3, backgroundColor: t.text, marginBottom: 24 }} />
      <Sans size={17} weight="400" color={t.textMute} style={{ lineHeight: 30, marginBottom: 48 }}>
        Find your people. Make a plan nearby.
      </Sans>
      <NeoBtn full invert onPress={() => { next(); }}>Get Started</NeoBtn>
      <View style={{ height: 14 }} />
      <Pressable onPress={() => { setStep(99); }} style={{ alignItems: 'center', paddingVertical: 8 }}>
        <Sans size={14} weight="700" color={t.text}>Already have an account? Log in</Sans>
      </Pressable>
      <View style={{ marginTop: 18 }}>
        <Sans size={12} color={t.textDim} style={{ textAlign: 'center' }}>Free to join · Community-first</Sans>
      </View>
    </View>
  );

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
        <Pressable accessibilityRole="button" disabled={isSending} onPress={() => {
          setError(null);
          set('password', '');
          setRecoveringPassword(true);
        }} style={{ alignSelf: 'flex-end', paddingVertical: 12 }}>
          <Sans size={14} weight="700" color={t.text}>Forgot password?</Sans>
        </Pressable>
        <NeoBtn full invert onPress={handleLogin} disabled={!vEmail.isValid || !form.password || isSending}>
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

  const renderName = () => {
    const vName = Validation.name(form.name);
    return (
      <View style={{ padding: 24, paddingTop: 40 }}>
        <Syne size={32} style={{ color: t.text, marginBottom: 8 }}>What shall{'\n'}we call you?</Syne>
        <Sans size={14} color={t.textMute} style={{ marginBottom: 28, lineHeight: 23 }}>This is how you'll appear across Outing.</Sans>
        <SLabel>Name</SLabel>
        <NeoInput value={form.name} onChangeText={(v) => set('name', v)} placeholder="Your name" autoCapitalize="words" />
        {form.name.length > 0 && !vName.isValid && <Sans size={11} color={t.danger} style={{ marginTop: 6 }}>{vName.error}</Sans>}
        <View style={{ height: 24 }} />
        <NeoBtn full onPress={next} disabled={!vName.isValid}>Continue →</NeoBtn>
      </View>
    );
  };

  const renderAccount = () => {
    const vEmail = Validation.email(form.email);
    const vPass = Validation.password(form.password);
    return (
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 24, paddingTop: 40, paddingBottom: 40 }}>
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
          accessibilityRole="button"
          accessibilityLabel="Select country code"
          onPress={() => {
            Keyboard.dismiss();
            setCountrySearch('');
            setCountryDropdownOpen(true);
          }}
          style={{ backgroundColor: t.surface, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, marginBottom: 10 }}
        >
          <Sans size={14} weight="700" color={t.text}>{selectedCountry.label} ({selectedCountry.dialCode})</Sans>
          <Sans size={11} color={t.textMute}>Tap to search country</Sans>
        </Pressable>
        <Modal
          visible={countryDropdownOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setCountryDropdownOpen(false)}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={{ flex: 1, backgroundColor: 'rgba(17,17,17,0.45)', justifyContent: 'center', padding: 20 }}
          >
            <Pressable
              style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
              onPress={() => setCountryDropdownOpen(false)}
            />
            <View style={{ backgroundColor: t.bg, borderWidth: 2, borderBottomWidth: 4, borderColor: t.borderHi, borderRadius: 14, maxHeight: '75%', overflow: 'hidden' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: t.borderHi, backgroundColor: t.surface }}>
                <Sans size={15} weight="700" color={t.text}>Select Country</Sans>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close country picker"
                  onPress={() => setCountryDropdownOpen(false)}
                  style={{ paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1.5, borderColor: t.borderHi, borderRadius: 8, backgroundColor: t.surfaceHigh }}
                >
                  <Sans size={12} weight="700" color={t.text}>Close</Sans>
                </Pressable>
              </View>
              <View style={{ padding: 12, borderBottomWidth: 1.5, borderBottomColor: t.border, backgroundColor: t.surface }}>
                <NeoInput
                  value={countrySearch}
                  onChangeText={setCountrySearch}
                  placeholder="Search country or code (e.g. India, +91)"
                />
              </View>
              <FlatList
                data={filteredCountries}
                keyExtractor={(item) => item.code}
                keyboardShouldPersistTaps="handled"
                style={{ maxHeight: 320 }}
                ListEmptyComponent={
                  <View style={{ padding: 20, alignItems: 'center' }}>
                    <Sans size={13} color={t.textMute}>No matching country found.</Sans>
                  </View>
                }
                renderItem={({ item: country }) => (
                  <Pressable
                    onPress={() => {
                      set('countryCode', country.code);
                      setCountryDropdownOpen(false);
                      setCountrySearch('');
                    }}
                    style={{ backgroundColor: form.countryCode === country.code ? t.surfaceHigh : t.surface, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
                  >
                    <Sans size={13} weight={form.countryCode === country.code ? '700' : '600'} color={t.text}>{country.label}</Sans>
                    <Sans size={13} weight="700" color={t.textMute}>{country.dialCode}</Sans>
                  </Pressable>
                )}
              />
            </View>
          </KeyboardAvoidingView>
        </Modal>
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
        <NeoBtn full invert onPress={handleSignUp} disabled={!vEmail.isValid || !vPass.isValid || !isSignupPhoneValid || isSending}>
          {isSending ? 'Creating...' : 'Create Account →'}
        </NeoBtn>

        <View style={{ marginTop: 20, alignItems: 'center' }}>
          <Pressable onPress={() => { setStep(99); setError(null); }}>
            <Sans size={13} color={t.textMute}>Already have an account? <Sans size={13} weight="700" color={t.text}>Log in</Sans></Sans>
          </Pressable>
        </View>
      </ScrollView>
    );
  };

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
                paddingHorizontal: 18, paddingVertical: 10,
                backgroundColor: form.gender === g ? t.invBg : t.surface,
                borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, borderRadius: 8,
              }}
            >
              <Sans size={14} weight="700" color={form.gender === g ? t.inv : t.text}>{g.charAt(0).toUpperCase() + g.slice(1)}</Sans>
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

  const renderContactLoc = () => {
    const hasCurrentLocation = typeof form.latitude === 'number' && typeof form.longitude === 'number';
    return (
      <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 40, gap: 16 }}>
        <Syne size={32} style={{ color: t.text }}>Your location</Syne>
        <Sans size={14} color={t.textMute}>Use your device location to find outings nearby.</Sans>
        {errorBanner}
        {hasCurrentLocation && typeof form.latitude === 'number' && typeof form.longitude === 'number' && (
          <MapPreviewCard
            latitude={form.latitude}
            longitude={form.longitude}
            label={form.city || 'Device location found'}
            zoom={13}
            height={180}
          />
        )}
        {locationError && <Sans size={14} color={t.danger}>{locationError}</Sans>}
        {locationGateSettings && <NeoBtn full onPress={() => { void Linking.openSettings(); }}>Open settings</NeoBtn>}
        {hasCurrentLocation ? (
          <View style={{ gap: 10 }}>
            <NeoBtn full invert onPress={saveLocation} disabled={isSending}>{isSending ? 'Saving…' : 'Continue →'}</NeoBtn>
            <NeoBtn full disabled={isResolvingLocation || isSending} onPress={() => { void locate(true); }}>
              {isResolvingLocation ? 'Updating…' : 'Refresh location'}
            </NeoBtn>
          </View>
        ) : (
          <NeoBtn full invert disabled={isResolvingLocation} onPress={() => { void locate(true); }}>
            {isResolvingLocation ? 'Locating…' : locationGateSettings ? 'Check again' : 'Use device location'}
          </NeoBtn>
        )}
      </ScrollView>
    );
  };

  const renderActivities = () => (
    <View style={{ flex: 1 }}>
      <ActivityBubblePicker selected={form.activities} onToggle={(id) => toggleAct(id)} title="What moves you?" />
      <View style={{ paddingHorizontal: 20, paddingBottom: 20, backgroundColor: t.bg }}>
        {errorBanner}
        <NeoBtn full invert onPress={saveInterests} disabled={isSending || form.activities.length === 0}>
          {form.activities.length > 0 ? 'Explore Outing →' : 'Select at least one'}
        </NeoBtn>
      </View>
    </View>
  );

  if (step === 99 && recoveringPassword) {
    return <PasswordRecoveryScreen initialEmail={form.email} onClose={email => {
      set('email', email);
      setRecoveringPassword(false);
    }} />;
  }
  if (step === 99) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        {renderLogin()}
      </View>
    );
  }

  const steps = [renderSplash, renderName, renderAccount, renderIdentity, renderContactLoc, renderActivities];

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: t.bg }}
    >
      {step > 0 && progressBar}
      {steps[step]()}
      {owner && step === 5 && offerDeviceSetup && (
        <PermissionGate owner={owner} onClose={() => setOfferDeviceSetup(false)} />
      )}

    </KeyboardAvoidingView>
  );
}

