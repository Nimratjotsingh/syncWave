import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../../theme/ThemeProvider';
import { motion } from '../../theme/tokens';

export interface GlassButtonProps {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  icon?: React.ReactNode;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  haptic?: boolean;
  accessibilityLabel?: string;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function GlassButton({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  loading,
  disabled,
  fullWidth,
  style,
  haptic = true,
  accessibilityLabel,
}: GlassButtonProps) {
  const { theme } = useTheme();
  const { colors, radii, typography } = theme;
  const scale = useSharedValue(1);

  const sizes = useMemo(
    () => ({
      sm: { height: 36, px: 14, font: 13 },
      md: { height: 48, px: 20, font: 15 },
      lg: { height: 56, px: 24, font: 16 },
    }),
    [],
  );
  const dims = sizes[size];

  const palette = useMemo(() => {
    switch (variant) {
      case 'primary':
        return { bg: colors.text, fg: colors.textInverse, border: 'transparent' };
      case 'secondary':
        return { bg: colors.glassStrong, fg: colors.text, border: colors.border };
      case 'danger':
        return { bg: colors.danger, fg: '#fff', border: 'transparent' };
      case 'ghost':
      default:
        return { bg: 'transparent', fg: colors.text, border: 'transparent' };
    }
  }, [variant, colors]);

  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  const handlePress = () => {
    if (disabled || loading) return;
    if (haptic) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onPress?.();
  };

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }}
      disabled={disabled || loading}
      onPressIn={() => {
        scale.value = withSpring(0.97, motion.spring);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, motion.spring);
      }}
      onPress={handlePress}
      style={[
        animatedStyle,
        {
          height: dims.height,
          paddingHorizontal: dims.px,
          borderRadius: variant === 'ghost' ? radii.md : radii.pill,
          backgroundColor: variant === 'primary' ? colors.text : palette.bg,
          borderWidth: variant === 'secondary' ? StyleSheet.hairlineWidth : 0,
          borderColor: palette.border,
          opacity: disabled ? 0.45 : 1,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: 8,
          overflow: 'hidden',
          width: fullWidth ? '100%' : undefined,
        },
        variant === 'primary' ? {
          shadowColor: '#000',
          shadowOpacity: theme.shadow.opacity * 0.8,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 6 },
          elevation: 6,
        } : null,
        style,
      ]}
    >
      {variant === 'primary' && (
        <LinearGradient
          colors={['rgba(255,255,255,0.16)', 'rgba(255,255,255,0)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
      )}
      {loading ? (
        <ActivityIndicator size="small" color={palette.fg} />
      ) : (
        <>
          {icon ? <View style={styles.icon}>{icon}</View> : null}
          <Text
            numberOfLines={1}
            style={{
              color: palette.fg,
              fontSize: dims.font,
              fontWeight: '600',
              letterSpacing: 0.1,
              fontFamily: typography.body.fontWeight === '400' ? undefined : undefined,
            }}
          >
            {label}
          </Text>
        </>
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  icon: { alignItems: 'center', justifyContent: 'center' },
});
