import { parseShareUrl, type ShareTarget } from './src/services/shareTarget';
import 'react-native-url-polyfill/auto';
import React, { useEffect, useRef, useState } from 'react';
import { Linking, StatusBar, View, ActivityIndicator, Text, Button } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';
import { AppNavigator } from './src/navigation/AppNavigator';
import { navigationRef, devControls } from './src/navigation/navigationRef';
import { DevLogger } from './src/components/dev/DevLogger';
import { useAppStore } from './src/store/appStore';
import { supabase, supabaseConfigError } from './src/services/supabaseClient';
import { startForegroundSync } from './src/services/foregroundSync';
import { restoreAppSession } from './src/services/appSession';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { ErrorToast } from './src/components/ui/ErrorToast';
import { APP_ENV } from '@env';

const isProductionRuntime = !__DEV__ || APP_ENV === 'production';

function getActiveRouteName(state: any): string {
  if (!state) return 'Unknown';
  const route = state.routes[state.index];
  if (route.state) return getActiveRouteName(route.state);
  return route.name;
}

function AppContent() {
  const { t, theme } = useTheme();
  const onboardingComplete = useAppStore((s) => s.onboardingComplete);
  const setOnboardingComplete = useAppStore((s) => s.setOnboardingComplete);
  const [restoreStatus, setRestoreStatus] = useState<'checking' | 'signedIn' | 'signedOut' | 'unavailable'>('checking');
  const [retry, setRetry] = useState(0);
  const sessionUserId = useAppStore((s) => s.session?.user?.id || null);
  const ready = onboardingComplete;
  const prevRoute = useRef('');
  const [pendingShare, setPendingShare] = useState<ShareTarget | null>(null);
  const [navReady, setNavReady] = useState(false);
  useEffect(() => {
    let active = true;
    let receivedLink = false;
    const receive = (url: string | null) => {
      const target = url && parseShareUrl(url);
      if (active && target) setPendingShare(target);
    };
    const subscription = Linking.addEventListener('url', event => { receivedLink = true; receive(event.url); });
    void Linking.getInitialURL().then(url => { if (!receivedLink) receive(url); }).catch(() => {});
    return () => { active = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    if (!ready || restoreStatus !== 'signedIn') { setNavReady(false); return; }
    if (!sessionUserId || !pendingShare || !navReady || !navigationRef.isReady()) return;
    const { kind, id } = pendingShare;
    if (kind === 'post' || kind === 'outing' || kind === 'group') {
      navigationRef.dispatch({ type: 'NAVIGATE', payload: { name: 'SharedItem', params: { kind, id: Number(id) } } });
    }
    if (kind === 'profile') navigationRef.dispatch({ type: 'NAVIGATE', payload: { name: 'UserDetails', params: { userUid: id } } });
    setPendingShare(null);
  }, [pendingShare, navReady, ready, restoreStatus, sessionUserId]);


  const [hydrated, setHydrated] = useState(false);
  const [storageDelayed, setStorageDelayed] = useState(false);
  const [hydrationAttempt, setHydrationAttempt] = useState(0);
  useEffect(() => {
    const finish = () => { setHydrated(true); setStorageDelayed(false); };
    const unsub = useAppStore.persist.onFinishHydration(finish);
    const timer = setTimeout(() => setStorageDelayed(!useAppStore.persist.hasHydrated()), 5000);
    if (useAppStore.persist.hasHydrated()) finish();
    else if (hydrationAttempt > 0) void useAppStore.persist.rehydrate();
    return () => { unsub(); clearTimeout(timer); };
  }, [hydrationAttempt]);

  useEffect(() => {
    if (!hydrated) return;
    let active = true;
    let revision = 0;
    let restoredUid: string | null = null;
    let timer: ReturnType<typeof setTimeout>;
    // Supabase emits INITIAL_SESSION on subscription. Defer auth calls until its lock is released.
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || event === 'USER_UPDATED') return;
      if (session && restoredUid === session.user.id && useAppStore.getState().session?.user?.id === restoredUid) {
        useAppStore.setState({ session });
        return;
      }
      restoredUid = null;
      clearTimeout(timer);
      const revisionAtStart = ++revision;
      if (!session || session.user.id !== useAppStore.getState().session?.user?.id) setRestoreStatus('checking');
      timer = setTimeout(async () => {
        const status = await restoreAppSession(event === 'SIGNED_IN' && session ? session : undefined);
        if (active && revisionAtStart === revision) {
          restoredUid = status === 'signedIn' ? useAppStore.getState().session?.user?.id ?? null : null;
          setRestoreStatus(status);
        }
      }, 0);
    });
    return () => {
      active = false;
      clearTimeout(timer);
      data.subscription.unsubscribe();
    };
  }, [hydrated, retry]);

  useEffect(() => {
    if (restoreStatus !== 'signedIn' || !sessionUserId || !ready) return;
    void useAppStore.getState().syncBackendData();
    return startForegroundSync(sessionUserId);
  }, [ready, restoreStatus, sessionUserId]);

  if (__DEV__) {
    devControls.setReady = (value: boolean) => {
      setOnboardingComplete(value);
    };
  }

  if (!hydrated && storageDelayed) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center', padding: 24 }}>
        <Text style={{ color: t.text }}>Your saved app data could not be loaded.</Text>
        <Button title="Retry" onPress={() => { setStorageDelayed(false); setHydrationAttempt(value => value + 1); }} />
      </SafeAreaView>
    );
  }

  if (restoreStatus === 'unavailable') {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center', padding: 24 }}>
        <Text style={{ color: t.text }}>We couldn't check your session. Check your connection and try again.</Text>
        <Button title="Retry" onPress={() => { setRestoreStatus('checking'); setRetry(value => value + 1); }} />
      </SafeAreaView>
    );
  }

  if (!hydrated || restoreStatus === 'checking') {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="small" color={t.text} />
      </View>
    );
  }

  if (!ready || (restoreStatus !== 'signedIn' && isProductionRuntime)) {
    const { OnboardingScreen } = require('./src/screens/onboarding/OnboardingScreen');
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'bottom']}>
        <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={t.bg} />
        <OnboardingScreen key={sessionUserId ?? 'guest'} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'bottom']}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={t.bg} />
      <NavigationContainer
        ref={navigationRef}
        onReady={() => setNavReady(true)}
        onStateChange={(state) => {
          const current = getActiveRouteName(state);
          if (current !== prevRoute.current) {
            if (!isProductionRuntime) {
              DevLogger.logNavigation(prevRoute.current || 'Init', current);
            }
            prevRoute.current = current;
          }
        }}
      >
        <AppNavigator />
      </NavigationContainer>
    </SafeAreaView>
  );
}

function StartupConfigError() {
  const { t, theme } = useTheme();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'bottom']}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={t.bg} />
      <View style={{ flex: 1, paddingHorizontal: 20, justifyContent: 'center' }}>
        <Text style={{ color: t.text, fontSize: 22, fontWeight: '700', marginBottom: 12 }}>
          App configuration error
        </Text>
        <Text style={{ color: t.textMute, fontSize: 15, lineHeight: 22 }}>
          {supabaseConfigError || 'Required environment variables are missing.'}
        </Text>
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  const DevTrigger = isProductionRuntime ? React.Fragment : require('./src/components/dev/DevTrigger').DevTrigger;
  const appTree = (
    <ErrorBoundary>
      <AppContent />
      <ErrorToast />
    </ErrorBoundary>
  );

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        {supabaseConfigError ? (
          <StartupConfigError />
        ) : (
          isProductionRuntime ? appTree : <DevTrigger>{appTree}</DevTrigger>
        )}
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
