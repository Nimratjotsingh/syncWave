import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';

export function GlassChip({
  label,
  selected,
  onPress,
  tone = 'default',
  size = 'md',
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  tone?: 'default' | 'accent' | 'danger';
  size?: 'sm' | 'md';
}) {
  const { theme } = useTheme();
  const { colors, radii } = theme;
  const accent = tone === 'accent' ? colors.accent : tone === 'danger' ? colors.danger : colors.text;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(selected) }}
      onPress={onPress}
      style={({ pressed }) => ({
        paddingHorizontal: size === 'sm' ? 12 : 14,
        paddingVertical: size === 'sm' ? 6 : 8,
        borderRadius: radii.pill,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: selected ? accent : colors.border,
        backgroundColor: selected ? `${accent}1F` : colors.glassSubtle,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <Text
        style={{
          color: selected ? accent : colors.textSecondary,
          fontSize: size === 'sm' ? 12 : 13,
          fontWeight: selected ? '700' : '500',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
