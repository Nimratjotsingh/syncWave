import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { useTheme } from '../../theme/ThemeProvider';

export interface GlassHeaderProps {
  title?: string;
  subtitle?: string;
  onBack?: () => void;
  right?: React.ReactNode;
  left?: React.ReactNode;
  large?: boolean;
  transparent?: boolean;
}

export function GlassHeader({ title, subtitle, onBack, right, left, large, transparent }: GlassHeaderProps) {
  const { theme, blurEnabled } = useTheme();
  const insets = useSafeAreaInsets();
  const { colors } = theme;

  return (
    <View style={{ paddingTop: insets.top }}>
      <View style={{ height: 56, justifyContent: 'center' }}>
        {!transparent && blurEnabled ? (
          <BlurView
            style={StyleSheet.absoluteFill}
            tint={colors.glassTint}
            intensity={28}
            experimentalBlurMethod="dimezisBlurView"
          />
        ) : null}
        {!transparent ? (
          <View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: colors.glassSubtle, borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth },
            ]}
          />
        ) : null}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 16,
            gap: 12,
          }}
        >
          {onBack ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={onBack}
              hitSlop={12}
              style={({ pressed }) => ({
                width: 36,
                height: 36,
                borderRadius: 18,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: pressed ? colors.border : 'transparent',
              })}
            >
              <Text style={{ color: colors.text, fontSize: 22, lineHeight: 24 }}>‹</Text>
            </Pressable>
          ) : (
            left
          )}
          <View style={{ flex: 1 }}>
            {title ? (
              <Text
                numberOfLines={1}
                style={{
                  color: colors.text,
                  fontSize: large ? 26 : 17,
                  fontWeight: '700',
                  letterSpacing: -0.3,
                }}
              >
                {title}
              </Text>
            ) : null}
            {subtitle ? (
              <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 12, marginTop: 1 }}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          {right}
        </View>
      </View>
    </View>
  );
}
