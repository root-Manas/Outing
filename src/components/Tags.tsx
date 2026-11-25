import { useActivityCatalog } from '../services/activityService';
import React from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { skillInfo } from '../data/catalog';
import { Sans } from './Wordmark';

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

export function PtsTag({ pts }: { pts: number }) {
  const { t } = useTheme();

  return (
    <View
      style={{
        backgroundColor: t.surface,
        borderWidth: 1,
        borderColor: t.border,
        paddingHorizontal: 6,
        paddingVertical: 3,
      }}
    >
      <Sans size={10} weight="700" color={t.textSub}>
        {pts} pts
      </Sans>
    </View>
  );
}

export function TrustedBadge() {
  const { t } = useTheme();

  return (
    <View
      style={{
        backgroundColor: t.text,
        borderWidth: 1,
        borderColor: t.text,
        paddingHorizontal: 5,
        paddingVertical: 2,
      }}
    >
      <Sans size={9} weight="700" color={t.bg}>
        Verified
      </Sans>
    </View>
  );
}

