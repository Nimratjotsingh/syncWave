import React, { useEffect } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { GlassSurface } from '../../components/glass/GlassSurface';
import { ScreenBackground } from '../../components/glass/ScreenBackground';
import { useTheme } from '../../theme/ThemeProvider';
import { APP_NAME, APP_TAGLINE } from '../../lib/config';

/** Shown while the stored session is being validated; the stack swaps itself. */
export function SplashScreen() {
  const { theme } = useTheme();
  const { colors } = theme;
  const pulse = useSharedValue(0.9);
  const spin = useSharedValue(0);

  useEffect(() => {
    pulse.value = withRepeat(withSequence(withTiming(1, { duration: 1100 }), withTiming(0.9, { duration: 1100 })), -1);
    spin.value = withRepeat(withTiming(1, { duration: 6000, easing: Easing.linear }), -1);
  }, [pulse, spin]);

  const orbStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }, { rotate: `${spin.value * 360}deg` }],
  }));

  return (
    <ScreenBackground>
      <View style={styles.center}>
        <Animated.View style={orbStyle}>
          <GlassSurface radius={44} style={styles.orb} intensity={60} glow>
            <LinearGradient
              colors={[colors.accent, colors.glowSecondary]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.wave}
            />
            <Image source={require('../../../assets/mark.png')} style={styles.mark} resizeMode="contain" />
          </GlassSurface>
        </Animated.View>
        <Text style={{ color: colors.text, fontSize: 30, fontWeight: '700', letterSpacing: -0.8, marginTop: 22 }}>
          {APP_NAME}
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: 14, marginTop: 6 }}>{APP_TAGLINE}</Text>
      </View>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  orb: { width: 88, height: 88, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  wave: { position: 'absolute', width: 120, height: 120, borderRadius: 60, opacity: 0.55 },
  mark: { width: 46, height: 46 },
});
