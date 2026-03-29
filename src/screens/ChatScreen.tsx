import React, { useState } from 'react';
import { ChatListScreen } from './chat/ChatListScreen';
import { ChatThreadScreen } from './chat/ChatThreadScreen';
import { UserRef } from '../store/appStore';

type ActiveThread = { type: 'direct' | 'group' | 'user'; id: UserRef } | null;

export function ChatScreen({ route, navigation }: any) {
  const userId = route?.params?.userId as UserRef | undefined;
  const groupId = route?.params?.groupId as number | undefined;

  // If deeplinked with a userId or groupId, open thread directly
  const initialThread: ActiveThread =
    typeof groupId === 'number' ? { type: 'group', id: groupId } :
    (typeof userId === 'number' || typeof userId === 'string') ? { type: 'user', id: userId } :
    null;

  const [active, setActive] = useState<ActiveThread>(initialThread);

  if (active) {
    return (
      <ChatThreadScreen
        type={active.type}
        id={active.id}
        onBack={() => setActive(null)}
      />
    );
  }

  return (
    <ChatListScreen
      navigation={navigation}
      onOpenThread={(type, id) => setActive({ type, id })}
    />
  );
}
