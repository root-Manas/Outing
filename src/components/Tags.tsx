import { useActivityCatalog } from '../features/activities/activityService.ts';
import React from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme/ThemeContext.tsx';
import { skillInfo } from '../lib/catalog.ts';
import { Sans } from './Wordmark.tsx';

export function ActTag({ id }: { id: string }) {
  const { t } = useTheme();
  const activityCatalog = useActivityCatalog([id]);
  const activity = activityCatalog.find((item) => item.id === id);

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: t.surfaceHigh,
        borderWidth: 1,
        borderColor: t.border,
        paddingHorizontal: 6,
        paddingVertical: 3,
      }}
    >
      <Sans size={10}>{activity?.emoji || '•'}</Sans>
      <Sans size={10} weight="700" color={t.textSub}>
        {activity?.label || (id?.startsWith('custom:') ? 'Custom activity' : id)}
      </Sans>
    </View>
  );
}

export function SkillTag({ level }: { level: string }) {
  const { t } = useTheme();
  const info = skillInfo(level);

  return (
    <View
      style={{
        backgroundColor: t.surfaceHigh,
        borderWidth: 1,
        borderColor: t.border,
        paddingHorizontal: 6,
        paddingVertical: 3,
      }}
    >
      <Sans size={10} weight="700" color={t.textSub}>
        {info.label}
      </Sans>
    </View>
  );
}

