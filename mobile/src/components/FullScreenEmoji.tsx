import React, { useEffect } from 'react';
import { StyleSheet, Text, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

/**
 * A single emoji shown large, centred over the whole screen. Mount a new
 * instance (with a fresh `key`) for every tap so the animation replays.
 */
export function FullScreenEmoji({ emoji }: { emoji: string }) {
  const { width, height } = useWindowDimensions();
  const scale = useSharedValue(0.25);
  const opacity = useSharedValue(0);

  useEffect(() => {
    opacity.value = withSequence(
      withTiming(1, { duration: 120 }),
      withDelay(950, withTiming(0, { duration: 280, easing: Easing.in(Easing.quad) })),
    );
    scale.value = withSequence(
      withSpring(1.12, { damping: 9, stiffness: 180 }),
      withTiming(1, { duration: 520, easing: Easing.out(Easing.quad) }),
    );
  }, [opacity, scale]);

  const animated = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  const size = Math.min(width, height) * 0.46;

  return (
    <Animated.View pointerEvents="none" style={[styles.root, animated]}>
      <Text style={{ fontSize: size, lineHeight: size * 1.15, textAlign: 'center' }}>{emoji}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1000,
    elevation: 1000,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
