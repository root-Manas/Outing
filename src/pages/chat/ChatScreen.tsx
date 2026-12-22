import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, BackHandler, AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ChatListScreen } from './ChatListScreen.tsx';
import { ChatThreadScreen } from './ChatThreadScreen.tsx';
import { UserRef, useAppStore } from '../../store/appStore.ts';
import { isUuid } from '../../app/routeHelpers.ts';
import { useTransientNotice } from '../../hooks/useTransientNotice';
import { useTheme } from '../../theme/ThemeContext.tsx';

type ActiveThread = { type: 'direct' | 'group' | 'user'; id: UserRef } | null;

export function ChatScreen({ route, navigation }: any) {
  const { t } = useTheme();
  const userId = route?.params?.userId as UserRef | undefined;
  const userUid = route?.params?.userUid as string | undefined;
  const directId = route?.params?.directId as number | undefined;
  const groupId = route?.params?.groupId as number | undefined;
  const startChatRealtime = useAppStore((s) => s.startChatRealtime);
  const stopChatRealtime = useAppStore((s) => s.stopChatRealtime);
  const [notice, setNotice] = useTransientNotice(3200);

  const routeUserUid = isUuid(userUid) ? userUid.trim() : '';
  const routeUserId = typeof userId === 'string' ? userId : '';
  const fallbackUserUid = isUuid(routeUserId) ? routeUserId.trim() : '';

  const initialThread: ActiveThread = useMemo(() => (
    typeof directId === 'number' ? { type: 'direct', id: directId } :
    typeof groupId === 'number' ? { type: 'group', id: groupId } :
    routeUserUid ? { type: 'user', id: routeUserUid } :
    fallbackUserUid ? { type: 'user', id: fallbackUserUid } :
    null
  ), [directId, fallbackUserUid, groupId, routeUserUid]);

  const [active, setActive] = useState<ActiveThread>(initialThread);

  useEffect(() => {
    if (initialThread) {
      setActive(initialThread);
      return;
    }
    if (typeof groupId === 'number' || typeof userId !== 'undefined' || typeof userUid !== 'undefined') {
      setActive(null);
    }
  }, [groupId, initialThread, userId, userUid]);

  useEffect(() => {
    const hasDirectThreadParams = typeof groupId !== 'number' && (typeof userId !== 'undefined' || typeof userUid !== 'undefined');
    if (hasDirectThreadParams && !initialThread) {
      setNotice('Direct chat requires a valid user UUID. Open the profile from search to start a conversation.');
    }
  }, [groupId, initialThread, setNotice, userId, userUid]);

  useFocusEffect(React.useCallback(() => {
    if (AppState.currentState !== 'background') startChatRealtime();
    const listener = AppState.addEventListener('change', next => {
      if (next === 'active') startChatRealtime();
      else if (next === 'background') stopChatRealtime();
    });
    return () => {
      listener.remove();
      stopChatRealtime();
    };
  }, [startChatRealtime, stopChatRealtime]));

  const closeThread = React.useCallback(() => {
    if (route?.name === 'ChatThread') {
      navigation.goBack();
      return;
    }
    setActive(null);
    navigation.setParams?.({ userId: undefined, userUid: undefined, groupId: undefined, directId: undefined });
  }, [navigation, route?.name]);

  useFocusEffect(React.useCallback(() => {
    if (!active) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      closeThread();
      return true;
    });
    return () => subscription.remove();
  }, [active, closeThread]));

  return (
    <View style={{ flex: 1 }}>
      {notice ? (
        <View style={{ position: 'absolute', top: 12, left: 12, right: 12, zIndex: 50, backgroundColor: t.text, borderWidth: 2, borderColor: t.text, paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ color: t.bg, fontFamily: 'DMSans_400Regular', fontSize: 12, lineHeight: 17 }}>{notice}</Text>
        </View>
      ) : null}

      {active ? (
        <ChatThreadScreen
          key={`${active.type}:${active.id}`}
          initialDraft={active.type === 'user' && active.id === routeUserUid && typeof route?.params?.draft === 'string'
            ? route.params.draft : undefined}
          initialDisplayName={typeof route?.params?.displayName === 'string' ? route.params.displayName : undefined}
          type={active.type}
          id={active.id}
          onBack={closeThread}
        />
      ) : (
        <ChatListScreen
          navigation={navigation}
          onOpenThread={(type, id) => setActive({ type, id })}
        />
      )}
    </View>
  );
}
