import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeProvider';
import { motion } from '../../theme/tokens';

export interface GlassInputProps extends Omit<TextInputProps, 'style'> {
  label?: string;
  hint?: string;
  error?: string;
  icon?: React.ReactNode;
  rightSlot?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
  secureToggle?: boolean;
}

export function GlassInput({
  label,
  hint,
  error,
  icon,
  rightSlot,
  containerStyle,
  secureToggle,
  secureTextEntry,
  onFocus,
  onBlur,
  ...rest
}: GlassInputProps) {
  const { theme } = useTheme();
  const { colors, radii } = theme;
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const progress = useSharedValue(0);

  const animatedBorder = useAnimatedStyle(() => ({
    borderColor: interpolateColor(
      progress.value,
      [0, 1],
      [error ? colors.danger : colors.border, error ? colors.danger : colors.accent],
    ),
  }));

  const active = focused;

  return (
    <View style={containerStyle}>
      {label ? (
        <Text
          style={{
            color: colors.textSecondary,
            fontSize: 12,
            fontWeight: '600',
            letterSpacing: 0.3,
            marginBottom: 8,
            textTransform: 'uppercase',
          }}
        >
          {label}
        </Text>
      ) : null}
      <Animated.View
        style={[
          {
            minHeight: 52,
            borderRadius: radii.lg,
            backgroundColor: colors.inputBackground,
            borderWidth: StyleSheet.hairlineWidth,
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 16,
            gap: 10,
          },
          animatedBorder,
          error ? { borderColor: colors.danger } : null,
        ]}
      >
        {icon ? <View>{icon}</View> : null}
        <TextInput
          {...rest}
          secureTextEntry={secureTextEntry && !revealed}
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.accent}
          onFocus={(e) => {
            setFocused(true);
            progress.value = withTiming(1, { duration: motion.fast });
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            progress.value = withTiming(0, { duration: motion.fast });
            onBlur?.(e);
          }}
          style={{
            flex: 1,
            color: colors.text,
            fontSize: 15,
            paddingVertical: 14,
            fontWeight: '500',
          }}
          accessibilityLabel={label}
        />
        {secureToggle ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            onPress={() => setRevealed((v) => !v)}
            hitSlop={10}
          >
            <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: '700' }}>
              {revealed ? 'HIDE' : 'SHOW'}
            </Text>
          </Pressable>
        ) : null}
        {rightSlot}
      </Animated.View>
      {error ? (
        <Text style={{ color: colors.danger, fontSize: 12, marginTop: 6, fontWeight: '500' }}>{error}</Text>
      ) : hint ? (
        <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 6 }}>{hint}</Text>
      ) : null}
      {active ? null : null}
    </View>
  );
}
