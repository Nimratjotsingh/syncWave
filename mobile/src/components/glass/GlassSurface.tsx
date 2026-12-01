import React from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../../theme/ThemeProvider';

export interface GlassSurfaceProps {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** strong = denser panel (sheets, modals); subtle = barely-there chips */
  variant?: 'regular' | 'strong' | 'subtle' | 'bar';
  radius?: number;
  intensity?: number;
  /** Disable blur for this surface (e.g. video overlays for performance). */
  noBlur?: boolean;
  tintColor?: string;
  borderless?: boolean;
  glow?: boolean;
}

/**
 * The single primitive every glass element is built from.
 *
 * Layers, back to front:
 *   BlurView (or flat translucent fallback on low-end devices)
 *   → tint wash → top sheen gradient → content → 1px hairline border.
 *
 * On Android we opt into the Dimezis blur implementation; if blur is disabled
 * (user setting or unsupported GPU) the same layered composition still works
 * because each layer carries its own translucency.
 */
export function GlassSurface({
  children,
  style,
  variant = 'regular',
  radius,
  intensity,
  noBlur,
  tintColor,
  borderless,
  glow,
}: GlassSurfaceProps) {
  const { theme, blurEnabled } = useTheme();
  const { colors, radii, shadow } = theme;
  const corner = radius ?? radii.lg;

  const backgroundColor =
    variant === 'strong'
      ? colors.glassStrong
      : variant === 'subtle'
        ? colors.glassSubtle
        : variant === 'bar'
          ? colors.tabBar
          : colors.glass;

  const useBlur = blurEnabled && !noBlur;
  const blurAmount = intensity ?? (variant === 'subtle' ? theme.blurIntensity * 0.6 : theme.blurIntensity);

  return (
    <View
      style={[
        {
          borderRadius: corner,
          backgroundColor: useBlur ? 'transparent' : backgroundColor,
          shadowColor: shadow.color,
          shadowOpacity: shadow.opacity * 0.7,
          shadowRadius: shadow.radius * 0.6,
          shadowOffset: { width: 0, height: shadow.offsetY * 0.4 },
          elevation: glow ? shadow.elevation : Math.max(0, shadow.elevation - 3),
        },
        style,
      ]}
    >
      <View style={[StyleSheet.absoluteFill, { borderRadius: corner, overflow: 'hidden' }]}>
        {useBlur ? (
          <BlurView
            style={StyleSheet.absoluteFill}
            intensity={blurAmount}
            tint={colors.glassTint}
            experimentalBlurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : undefined}
          />
        ) : null}
        <View style={[StyleSheet.absoluteFill, { backgroundColor }]} />
        {tintColor ? (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: tintColor }]} />
        ) : null}
        <LinearGradient
          colors={colors.sheen}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 0.55 }}
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { opacity: variant === 'subtle' ? 0.5 : 0.9 }]}
        />
        {glow ? (
          <LinearGradient
            colors={[colors.accentSoft, 'transparent']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
          />
        ) : null}
      </View>

      {borderless ? null : (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: corner,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.border,
              borderTopColor: colors.borderStrong,
              borderTopWidth: StyleSheet.hairlineWidth + 0.3,
            },
          ]}
        />
      )}
      {children}
    </View>
  );
}
