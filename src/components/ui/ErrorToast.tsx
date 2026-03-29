import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Animated, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import { useAppStore } from '../../store/appStore';

export const ErrorToast = () => {
  const { t, theme } = useTheme();
  const insets = useSafeAreaInsets();
  const errors = useAppStore(s => s.errors);
  const removeError = useAppStore(s => s.removeError);

  const [slideAnim] = useState(new Animated.Value(-100));
  const currentError = errors.length > 0 ? errors[0] : null;

  useEffect(() => {
    if (currentError) {
      Animated.spring(slideAnim, {
        toValue: 0,
        useNativeDriver: true,
        bounciness: 0,
        speed: 12
      }).start();

      const timer = setTimeout(() => {
        handleDismiss(currentError.id);
      }, 5000);

      return () => clearTimeout(timer);
    } else {
      Animated.timing(slideAnim, {
        toValue: -150,
        duration: 300,
        useNativeDriver: true,
      }).start();
    }
  }, [currentError, slideAnim]);

  const handleDismiss = (id: string) => {
    Animated.timing(slideAnim, {
      toValue: -150,
      duration: 300,
      useNativeDriver: true,
    }).start(() => {
      removeError(id);
    });
  };

  if (!currentError && slideAnim.constructor.name === '_Value' && (slideAnim as any)._value <= -149) {
    return null;
  }

  const isDark = theme === 'dark';

  return (
    <Animated.View
      style={[
        styles.container,
        {
          top: Math.max(insets.top, 16),
          transform: [{ translateY: slideAnim }],
        }
      ]}
      pointerEvents="box-none"
    >
      <View style={[
        styles.toast, 
        { 
          backgroundColor: isDark ? '#FFF' : '#000',
          borderColor: isDark ? '#000' : '#FFF',
          shadowColor: isDark ? '#FFF' : '#000',
        }
      ]}>
        <View style={styles.textContainer}>
          <Text style={[styles.title, { color: isDark ? '#000' : '#FFF' }]}>
            {currentError?.message || 'Error occurred'}
          </Text>
          {!!currentError?.context && (
            <Text style={[styles.context, { color: isDark ? '#444' : '#CCC' }]} numberOfLines={2}>
              {currentError.context}
            </Text>
          )}
        </View>
        <TouchableOpacity 
          onPress={() => currentError && handleDismiss(currentError.id)}
          style={styles.closeButton}
        >
          <Text style={[styles.closeIcon, { color: isDark ? '#000' : '#FFF' }]}>✕</Text>
        </TouchableOpacity>
      </View>
    </Animated.View>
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
