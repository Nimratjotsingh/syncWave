import React, { useCallback, useEffect } from 'react';
import { Dimensions, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../../theme/ThemeProvider';
import { motion } from '../../theme/tokens';

export interface GlassBottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  /** Fraction of screen height the sheet may occupy. */
  heightRatio?: number;
  showHandle?: boolean;
}

const SCREEN_H = Dimensions.get('window').height;

export function GlassBottomSheet({
  visible,
  onClose,
  title,
  children,
  heightRatio = 0.78,
  showHandle = true,
}: GlassBottomSheetProps) {
  const { theme, blurEnabled } = useTheme();
  const insets = useSafeAreaInsets();
  const { colors, radii } = theme;
  const height = Math.min(SCREEN_H * heightRatio, SCREEN_H - insets.top - 24);
  const translateY = useSharedValue(height);
  const backdrop = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      backdrop.value = withTiming(1, { duration: motion.base });
      translateY.value = withSpring(0, motion.springSoft);
    } else {
      backdrop.value = withTiming(0, { duration: motion.fast });
      translateY.value = withTiming(height, { duration: motion.base });
    }
  }, [visible, height, translateY, backdrop]);

  const close = useCallback(() => onClose(), [onClose]);

  const pan = Gesture.Pan()
    .onUpdate((event) => {
      translateY.value = Math.max(0, event.translationY);
    })
    .onEnd((event) => {
      if (event.translationY > 140 || event.velocityY > 900) {
        translateY.value = withTiming(height, { duration: motion.base });
        runOnJS(close)();
      } else {
        translateY.value = withSpring(0, motion.springSoft);
      }
    });

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.value }] }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }));

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={close}>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Animated.View
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }, backdropStyle]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close sheet" />
        </Animated.View>

        <GestureDetector gesture={pan}>
          <Animated.View
            style={[
              sheetStyle,
              {
                height,
                borderTopLeftRadius: radii.xl + 4,
                borderTopRightRadius: radii.xl + 4,
                overflow: 'hidden',
                paddingBottom: insets.bottom,
                shadowColor: '#000',
                shadowOpacity: theme.shadow.opacity,
                shadowRadius: 24,
                shadowOffset: { width: 0, height: -8 },
                elevation: 24,
              },
            ]}
          >
            {blurEnabled ? (
              <BlurView
                style={StyleSheet.absoluteFill}
                intensity={theme.blurIntensity + 10}
                tint={colors.glassTint}
                experimentalBlurMethod="dimezisBlurView"
              />
            ) : null}
            <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.glassStrong }]} />
            <LinearGradient
              colors={colors.sheen}
              start={{ x: 0, y: 0 }}
              end={{ x: 0.7, y: 0.4 }}
              pointerEvents="none"
              style={StyleSheet.absoluteFill}
            />
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                {
                  borderTopLeftRadius: radii.xl + 4,
                  borderTopRightRadius: radii.xl + 4,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: colors.border,
                  borderTopColor: colors.borderStrong,
                },
              ]}
            />

            {showHandle ? (
              <View style={{ alignItems: 'center', paddingTop: 10, paddingBottom: 4 }}>
                <View style={{ width: 38, height: 4, borderRadius: 2, backgroundColor: colors.borderStrong }} />
              </View>
            ) : null}
            {title ? (
              <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 }}>
                <Text style={{ color: colors.text, fontSize: 19, fontWeight: '700', letterSpacing: -0.3 }}>
                  {title}
                </Text>
              </View>
            ) : null}
            <View style={{ flex: 1 }}>{children}</View>
          </Animated.View>
        </GestureDetector>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({});
