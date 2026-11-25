import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

type Preference = 'pinned' | 'archived' | 'muted';
type ThreadPreferences = Partial<Record<Preference, boolean>>;
type PreferencesByThread = Record<string, ThreadPreferences>;

export const threadPreferenceKey = (account: string, kind: 'direct' | 'group', id: string | number) =>
  `${account}:${kind}:${id}`;

export const useThreadPreferences = create<{
  threads: PreferencesByThread;
  toggle: (key: string, preference: Preference) => void;
}>()(persist((set) => ({
  threads: {},
  toggle: (key, preference) => set(({ threads }) => ({
    threads: {
      ...threads,
      [key]: { ...threads[key], [preference]: !threads[key]?.[preference] },
    },
  })),
}), {
  name: 'outing-chat-thread-preferences',
  storage: createJSONStorage(() => AsyncStorage),
}));
