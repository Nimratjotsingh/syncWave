import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

export function SettingRow({
  label,
  description,
  value,
  onValueChange,
  onPress,
  rightText,
  destructive,
  disabled,
}: {
  label: string;
  description?: string;
  value?: boolean;
  onValueChange?: (value: boolean) => void;
  onPress?: () => void;
  rightText?: string;
  destructive?: boolean;
  disabled?: boolean;
}) {
  const { theme } = useTheme();
  const { colors } = theme;

  const content = (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: destructive ? colors.danger : colors.text, fontSize: 14, fontWeight: '500' }}>
          {label}
        </Text>
        {description ? (
          <Text style={{ color: colors.textMuted, fontSize: 11, lineHeight: 16, marginTop: 3 }}>{description}</Text>
        ) : null}
      </View>
      {value !== undefined && onValueChange ? (
        <Switch
          value={value}
          onValueChange={onValueChange}
          disabled={disabled}
          trackColor={{ false: colors.border, true: colors.accentSoft }}
          thumbColor={value ? colors.accent : colors.textMuted}
          accessibilityLabel={label}
        />
      ) : rightText ? (
        <Text style={{ color: colors.textMuted, fontSize: 12 }}>{rightText}</Text>
      ) : null}
    </View>
  );

  if (!onPress) return content;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => ({ opacity: pressed ? 0.65 : 1 })}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 11 },
});
