import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, Modal, Keyboard, Platform, PanResponder, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';


const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function BottomTabBar({ state, navigation }: any) {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  const [createOpen, setCreateOpen] = useState(false);
  const afterDismiss = useRef<(() => void) | null>(null);
  const [kbVisible, setKbVisible] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s1 = Keyboard.addListener(showEvent, () => setKbVisible(true));
    const s2 = Keyboard.addListener(hideEvent, () => setKbVisible(false));
    return () => { s1.remove(); s2.remove(); };
  }, []);

  if (kbVisible) return null;
  const tabs = [
    { name: 'OutingsTab', label: 'OUTINGS' },
    { name: 'FeedTab', label: 'FEED' },
    { name: 'SearchTab', label: 'SEARCH' },
    { name: 'ChatTab', label: 'CHAT' },
    { name: 'MeTab', label: 'ME' },
  ];

  const closeCreate = () => setCreateOpen(false);
  const openCreateOuting = () => {
    navigation.getParent()?.navigate('CreateOuting');
  };
  const activeTabName = tabs[state.index]?.name;
  const showFloatingCreate = activeTabName === 'OutingsTab' || activeTabName === 'FeedTab';

  const actionsByTab: Record<string, { label: string; run: () => void }[]> = {
    OutingsTab: [{ label: 'Create Outing', run: openCreateOuting }],
    FeedTab: [
      { label: 'Post', run: () => navigation.navigate('FeedTab', { openComposer: true }) },
      { label: 'Story', run: () => navigation.navigate('FeedTab', { openStory: true }) },
    ],
    MeTab: [],
  };
  const activeActions = actionsByTab[activeTabName] || [];

  const onFabPress = () => {
    if (activeActions.length === 1) {
      activeActions[0].run();
      return;
    }
    setCreateOpen(true);
  };

  return (
    <View style={{ position: 'relative', backgroundColor: t.bg }}>
      <Modal visible={createOpen} transparent animationType="fade" onRequestClose={closeCreate} onDismiss={() => { const run = afterDismiss.current; afterDismiss.current = null; run?.(); }}>
        <Pressable onPress={closeCreate} style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'flex-end' }}>
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{
              backgroundColor: t.bg,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              borderTopWidth: 1,
              borderTopColor: t.border,
              paddingHorizontal: 18,
              paddingTop: 18,
              paddingBottom: 24 + insets.bottom,
              gap: 10,
            }}
          >
            <Text style={{ fontFamily: 'Syne_0', fontSize: 12, color: t.textMute, letterSpacing: 1, textTransform: 'uppercase' }}>
              Create
            </Text>
            {activeActions.map((action) => (
              <Pressable key={action.label} accessibilityRole="button" onPress={() => {
                if (Platform.OS === 'ios') afterDismiss.current = action.run;
                closeCreate();
                if (Platform.OS !== 'ios') action.run();
              }} style={{ backgroundColor: t.surface, borderRadius: 16, borderWidth: 1, borderColor: t.border, paddingVertical: 14, paddingHorizontal: 14 }}>
                <Text style={{ fontFamily: 'Syne_0', fontSize: 14, color: t.text }}>{action.label}</Text>
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      {showFloatingCreate ? (
        <Pressable
          accessibilityRole="button" accessibilityLabel={activeTabName === 'OutingsTab' ? 'Create outing' : 'Create'}
          onPress={onFabPress}
          style={{
            position: 'absolute',
            right: 18,
            bottom: 64 + insets.bottom,
            width: 58,
            height: 58,
            borderRadius: 29,
            backgroundColor: t.text,
            borderWidth: 2,
            borderColor: t.bg,
            alignItems: 'center',
            justifyContent: 'center',
            shadowColor: t.shadow,
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 1,
            shadowRadius: 0,
            elevation: 8,
            zIndex: 20,
          }}
        >
          <Text style={{ fontSize: 28, color: t.bg, marginTop: -2 }}>+</Text>
        </Pressable>
      ) : null}

      <View style={{ backgroundColor: t.bg, borderTopWidth: 2, borderTopColor: t.border, flexDirection: 'row', paddingBottom: insets.bottom }}>
        {tabs.map((tab, i) => {
          const isFocused = state.index === i;
          return (
            <Pressable
              key={tab.name}
              onPress={() => navigation.navigate(tab.name)}
              style={{
                flex: 1, paddingTop: 11, paddingBottom: 13,
                borderRightWidth: i < tabs.length - 1 ? 1 : 0,
                borderRightColor: t.border,
                alignItems: 'center', gap: 3,
                backgroundColor: t.bg,
              }}
            >
              <View style={{ width: 18, height: 2, backgroundColor: isFocused ? t.text : 'transparent', marginBottom: 4 }} />
              <Text style={{
                fontFamily: 'Syne_0', fontWeight: '800',
                fontSize: 8, color: isFocused ? t.text : t.textDim,
                letterSpacing: 0.8,
              }}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function SwipeTab({ navigation, children }: { navigation: any; children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const responder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => {
      if (Keyboard.isVisible() || g.numberActiveTouches !== 1 || Math.abs(g.dx) < 20 || Math.abs(g.dx) < 2.5 * Math.abs(g.dy)) return false;
      return (g.dx > 0 && g.x0 <= 36) || (g.dx < 0 && g.x0 >= width - 36);
    },
    onPanResponderRelease: (_, g) => {
      if (Math.abs(g.dx) < 55 || Math.abs(g.dx) < 2 * Math.abs(g.dy)) return;
      const state = navigation.getState();
      const next = state.routes[state.index + (g.dx < 0 ? 1 : -1)];
      if (next) navigation.navigate(next.name);
    },
  }), [navigation, width]);
  return <View style={{ flex: 1 }} {...responder.panHandlers}>{children}</View>;
}

function MainTabsScreen() {
  return (
    <Tab.Navigator
      initialRouteName="OutingsTab"
      backBehavior="fullHistory"
      screenLayout={({ navigation, children }) => <SwipeTab navigation={navigation}>{children}</SwipeTab>}
      tabBar={(props) => <BottomTabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tab.Screen name="OutingsTab" getComponent={() => require('../screens/OutingsScreen').OutingsScreen} />
      <Tab.Screen name="FeedTab" getComponent={() => require('../screens/FeedScreen').FeedScreen} />
      <Tab.Screen name="SearchTab" getComponent={() => require('../screens/SearchOverlayScreen').SearchOverlayScreen} />
      <Tab.Screen name="ChatTab" getComponent={() => require('../screens/ChatScreen').ChatScreen} />
      <Tab.Screen name="MeTab" getComponent={() => require('../screens/MeScreen').MeScreen} />
    </Tab.Navigator>
  );
}
MainTabsScreen.displayName = 'MainTabsScreen';

export function AppNavigator() {
  return (
    <Stack.Navigator screenOptions={{ 
      headerShown: false, 
      animation: 'slide_from_right',
      gestureEnabled: true,
      gestureDirection: 'horizontal'
    }}>
      <Stack.Screen name="Main" component={MainTabsScreen} />
      <Stack.Screen name="ChatThread" getComponent={() => require('../screens/ChatScreen').ChatScreen} />
      <Stack.Screen name="SharedItem" getComponent={() => require('../screens/details/SharedItemScreen').SharedItemScreen} />
      <Stack.Screen name="GroupDetails" getComponent={() => require('../screens/details/GroupDetailsScreen').GroupDetailsScreen} />
      <Stack.Screen name="OutingDetails" getComponent={() => require('../screens/details/OutingDetailsScreen').OutingDetailsScreen} />
      <Stack.Screen name="PostDetails" getComponent={() => require('../screens/details/PostDetailsScreen').PostDetailsScreen} />
      <Stack.Screen name="UserDetails" getComponent={() => require('../screens/details/UserDetailsScreen').UserDetailsScreen} />
      <Stack.Screen name="CreateOuting" getComponent={() => require('../screens/CreateOutingScreen').CreateOutingScreen} />
      <Stack.Screen name="CreateChatGroup" getComponent={() => require('../screens/CreateChatGroupScreen').CreateChatGroupScreen} />
      <Stack.Screen name="Notifications" getComponent={() => require('../screens/NotificationsScreen').NotificationsScreen} />
      <Stack.Screen name="MyOutings" getComponent={() => require('../screens/MyOutingsScreen').MyOutingsScreen} />
      <Stack.Screen name="EditProfile" getComponent={() => require('../screens/EditProfileScreen').EditProfileScreen} />

    </Stack.Navigator>
  );
}
