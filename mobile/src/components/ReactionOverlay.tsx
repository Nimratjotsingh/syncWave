import React, { useEffect, useMemo } from 'react';
import { Dimensions, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useRoomStore } from '../store/roomStore';

const { width, height } = Dimensions.get('window');
const LIFETIME = 2600;

function seedFrom(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) % 10_007;
  return hash;
}

/**
 * Floating emoji layer above the video. Reactions are ephemeral UI only; the
 * room store keeps the last 40 and prunes them after their animation ends.
 */
export function ReactionOverlay() {
  const reactions = useRoomStore((s) => s.reactions);
  const removeReaction = useRoomStore((s) => s.removeReaction);

  useEffect(() => {
    if (!reactions.length) return;
    const timers = reactions.map((reaction) =>
      setTimeout(() => removeReaction(reaction.id), LIFETIME),
    );
    return () => timers.forEach(clearTimeout);
  }, [reactions, removeReaction]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {reactions.map((reaction) => (
        <FloatingEmoji
          key={reaction.id}
          id={reaction.id}
          emoji={reaction.emoji}
          name={reaction.displayName ?? ''}
        />
      ))}
    </View>
  );
}

function FloatingEmoji({ id, emoji, name }: { id: string; emoji: string; name: string }) {
  const progress = useSharedValue(0);
  const seed = useMemo(() => seedFrom(id), [id]);
  const startX = useMemo(() => width * 0.15 + (seed % 70) * (width * 0.7 / 70), [seed]);
  const drift = useMemo(() => ((seed % 2 === 0 ? 1 : -1) * (12 + (seed % 40))), [seed]);
  const delay = useMemo(() => (seed % 220), [seed]);

  useEffect(() => {
    progress.value = withDelay(
      delay,
      withTiming(1, { duration: LIFETIME - delay, easing: Easing.out(Easing.quad) }),
    );
  }, [delay, progress]);

  const style = useAnimatedStyle(() => ({
    opacity: progress.value < 0.75 ? 1 : 1 - (progress.value - 0.75) / 0.25,
    transform: [
      { translateY: -progress.value * height * 0.42 },
      { translateX: Math.sin(progress.value * Math.PI * 2) * drift },
      { scale: 0.85 + progress.value * 0.5 },
    ],
  }));

  return (
    <Animated.View style={[styles.item, { left: startX, bottom: 90 + (seed % 60) }, style]}>
      <Text style={{ fontSize: 28 }}>{emoji}</Text>
      {name ? (
        <Text numberOfLines={1} style={styles.name}>
          {name}
        </Text>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  item: { position: 'absolute', alignItems: 'center' },
  name: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 9,
    fontWeight: '600',
    maxWidth: 70,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 3,
  },
});
