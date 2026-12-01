import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import { GlassSurface } from './GlassSurface';
import { useTheme } from '../../theme/ThemeProvider';

export interface GlassCardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  onLongPress?: () => void;
  padding?: number;
  radius?: number;
  variant?: 'regular' | 'strong' | 'subtle';
  glow?: boolean;
  noBlur?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
}

export function GlassCard({
  children,
  style,
  onPress,
  onLongPress,
  padding,
  radius,
  variant = 'regular',
  glow,
  noBlur,
  disabled,
  accessibilityLabel,
}: GlassCardProps) {
  const { theme } = useTheme();
  const pad = padding ?? theme.spacing(4);

  const content = (
    <GlassSurface
      style={style}
      radius={radius}
      variant={variant}
      glow={glow}
      noBlur={noBlur}
    >
      <View style={{ padding: pad }}>{children}</View>
    </GlassSurface>
  );

  if (!onPress && !onLongPress) return content;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={() => {
        if (disabled) return;
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress?.();
      }}
      onLongPress={
        onLongPress
          ? () => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              onLongPress();
            }
          : undefined
      }
      style={({ pressed }) => [
        { opacity: disabled ? 0.55 : 1, transform: [{ scale: pressed ? 0.985 : 1 }] },
        styles.pressable,
      ]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressable: { alignSelf: 'stretch' },
});
