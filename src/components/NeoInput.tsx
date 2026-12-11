import React, { useState } from 'react';
import { View, TextInput, Text, TextInputProps, ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeContext.tsx';

interface NeoInputProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  keyboardType?: TextInputProps['keyboardType'];
  prefix?: string;
  style?: ViewStyle;
  onSubmitEditing?: () => void;
  autoCapitalize?: TextInputProps['autoCapitalize'];
  secureTextEntry?: boolean;
  editable?: boolean;
  maxLength?: number;
  autoComplete?: TextInputProps['autoComplete'];
}

export function NeoInput({
  value,
  onChangeText,
  placeholder,
  keyboardType = 'default',
  prefix,
  style,
  onSubmitEditing,
  autoCapitalize,
  secureTextEntry, editable, maxLength, autoComplete,
}: NeoInputProps) {
  const { t } = useTheme();
  const [focused, setFocused] = useState(false);

  return (
    <View
      style={[
        {
          backgroundColor: t.surface,
          borderWidth: 2,
          borderColor: focused ? t.borderHi : t.border,
          borderRadius: 12,
          overflow: 'hidden',
          flexDirection: 'row',
          alignItems: 'stretch',
        },
        style,
      ]}
    >
      {prefix && (
        <View
          style={{
            paddingHorizontal: 14,
            paddingVertical: 15,
            backgroundColor: t.surfaceHigh,
            borderRightWidth: 2,
            borderRightColor: t.border,
            justifyContent: 'center',
          }}
        >
          <Text
            style={{
              fontFamily: 'DMSans_400Regular',
              fontSize: 15,
              color: t.textMute,
            }}
          >
            {prefix}
          </Text>
        </View>
      )}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={t.textDim}
        keyboardType={keyboardType}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onSubmitEditing={onSubmitEditing}
        autoCapitalize={autoCapitalize}
        secureTextEntry={secureTextEntry}
        editable={editable}
        maxLength={maxLength}
        autoComplete={autoComplete}
        accessibilityLabel={placeholder}
        style={{
          flex: 1,
          backgroundColor: 'transparent',
          fontFamily: 'DMSans_400Regular',
          fontSize: 15,
          color: t.text,
          paddingHorizontal: 16,
          paddingVertical: 15,
        }}
      />
    </View>
  );
}


