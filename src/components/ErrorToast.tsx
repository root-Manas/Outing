import React, { useEffect } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext.tsx';
import { useAppStore } from '../store/appStore.ts';

export const ErrorToast = () => {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  const errors = useAppStore(s => s.errors);
  const removeError = useAppStore(s => s.removeError);

  const currentError = errors.length > 0 ? errors[0] : null;

  useEffect(() => {
    if (!currentError) return;
    const timer = setTimeout(() => removeError(currentError.id), 5000);
    return () => clearTimeout(timer);
  }, [currentError, removeError]);

  if (!currentError) {
    return null;
  }

  return (
    <View
      style={[
        styles.container,
        {
          top: Math.max(insets.top, 16),
        }
      ]}
      pointerEvents="box-none"
    >
      <View style={[
        styles.toast, 
        { 
          backgroundColor: t.invBg,
          borderColor: t.inv,
          shadowColor: t.shadow,
        }
      ]}>
        <View style={styles.textContainer}>
          <Text style={[styles.title, { color: t.inv }]}>
            {currentError?.message || 'Error occurred'}
          </Text>
          {!!currentError?.context && (
            <Text style={[styles.context, { color: t.inv, opacity: 0.78 }]} numberOfLines={2}>
              {currentError.context}
            </Text>
          )}
        </View>
        <Pressable
          onPress={() => currentError && removeError(currentError.id)}
          style={styles.closeButton}
        >
          <Text style={[styles.closeIcon, { color: t.inv }]}>✕</Text>
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 9999,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderWidth: 2,
    borderRadius: 0, 
    shadowOffset: { width: 4, height: 4 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 8,
  },
  textContainer: {
    flex: 1,
    marginRight: 12,
  },
  title: {
    fontWeight: '800',
    fontSize: 16,
    fontFamily: 'Inter-Black',
    textTransform: 'uppercase',
  },
  context: {
    fontSize: 14,
    fontFamily: 'Inter-Medium',
    marginTop: 4,
  },
  closeButton: {
    padding: 4,
  },
  closeIcon: {
    fontSize: 20,
    fontWeight: 'bold',
  }
});
