import React, { useEffect } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { GlassSurface } from './GlassSurface';
import { GlassButton } from './GlassButton';
import { useTheme } from '../../theme/ThemeProvider';
import { motion } from '../../theme/tokens';

export interface GlassModalProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm?: () => void;
  destructive?: boolean;
  loading?: boolean;
}

export function GlassModal({
  visible,
  onClose,
  title,
  description,
  children,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onConfirm,
  destructive,
  loading,
}: GlassModalProps) {
  const { theme } = useTheme();
  const { colors, radii } = theme;
  const opacity = useSharedValue(0);
  const scale = useSharedValue(0.94);

  useEffect(() => {
    if (visible) {
      opacity.value = withTiming(1, { duration: motion.fast });
      scale.value = withSpring(1, motion.spring);
    } else {
      opacity.value = withTiming(0, { duration: motion.fast });
      scale.value = withTiming(0.96, { duration: motion.fast });
    }
  }, [visible, opacity, scale]);

  const animated = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }] }));

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} onPress={onClose} />
        <Animated.View style={[animated, { width: '88%', maxWidth: 420 }]}>
          <GlassSurface variant="strong" radius={radii.xl} intensity={50}>
            <View style={{ padding: 24, gap: 12 }}>
              {title ? (
                <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 }}>
                  {title}
                </Text>
              ) : null}
              {description ? (
                <Text style={{ color: colors.textSecondary, fontSize: 14, lineHeight: 21 }}>{description}</Text>
              ) : null}
              {children}
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
                <View style={{ flex: 1 }}>
                  <GlassButton label={cancelLabel} variant="secondary" onPress={onClose} fullWidth />
                </View>
                {onConfirm ? (
                  <View style={{ flex: 1 }}>
                    <GlassButton
                      label={confirmLabel}
                      variant={destructive ? 'danger' : 'primary'}
                      onPress={onConfirm}
                      loading={loading}
                      fullWidth
                    />
                  </View>
                ) : null}
              </View>
            </View>
          </GlassSurface>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
