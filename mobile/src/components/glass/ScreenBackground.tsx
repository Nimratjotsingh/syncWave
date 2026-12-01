import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../../theme/ThemeProvider';

/**
 * The ambient layer behind every screen. Two soft colour blooms sit on a
 * vertical gradient; glass panels above sample these colours through blur, which
 * is what makes the surface read as real frosted glass instead of flat grey.
 */
export function ScreenBackground({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  const { colors } = theme;

  return (
    <View style={[{ flex: 1, backgroundColor: colors.background }, style]}>
      <LinearGradient colors={colors.gradient} style={StyleSheet.absoluteFill} />
      <View
        pointerEvents="none"
        style={[
          styles.bloom,
          {
            backgroundColor: colors.glowPrimary,
            top: -120,
            right: -100,
            width: 340,
            height: 340,
          },
        ]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.bloom,
          {
            backgroundColor: colors.glowSecondary,
            bottom: -140,
            left: -120,
            width: 360,
            height: 360,
          },
        ]}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  bloom: { position: 'absolute', borderRadius: 999, opacity: 0.9 },
});
