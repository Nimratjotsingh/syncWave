import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassChip } from '../../components/glass/GlassChip';
import { GlassButton } from '../../components/glass/GlassButton';
import { SettingRow } from '../../components/SettingRow';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';
import type { ThemeMode } from '../../theme/tokens';

export function ThemeSettingsScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'ThemeSettings'>) {
  const { theme, mode, setMode, scheme, blurEnabled, setBlurEnabled } = useTheme();
  const { colors } = theme;

  return (
    <Screen header={<GlassHeader title="Appearance" onBack={() => navigation.goBack()} />} scroll>
      <GlassCard style={{ marginBottom: 14 }}>
        <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>Theme</Text>
        <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4, marginBottom: 12 }}>
          System follows your device's light or dark setting. Both themes share the same layout.
        </Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {(['system', 'light', 'dark'] as ThemeMode[]).map((option) => (
            <GlassChip
              key={option}
              label={option[0].toUpperCase() + option.slice(1)}
              selected={mode === option}
              onPress={() => setMode(option)}
            />
          ))}
        </View>
        <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 10 }}>Active: {scheme}</Text>
      </GlassCard>

      <GlassCard style={{ marginBottom: 14 }}>
        <SettingRow
          label="Glass blur"
          description="Blur uses GPU time. Disable it to fall back to layered translucent panels."
          value={blurEnabled}
          onValueChange={setBlurEnabled}
        />
      </GlassCard>

      <GlassCard glow>
        <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 12 }}>
          PREVIEW
        </Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <GlassCard padding={12} variant="subtle">
              <Text style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}>Subtitle panel</Text>
              <Text style={{ color: colors.textMuted, fontSize: 10, marginTop: 4 }}>Queue and chat surfaces</Text>
            </GlassCard>
          </View>
          <GlassButton label="Primary" size="sm" onPress={() => undefined} />
        </View>
        <Text style={{ color: colors.textMuted, fontSize: 11, lineHeight: 16, marginTop: 14 }}>
          Each panel blurs the gradient behind it, adds a bright top hairline and a soft sheen, then a light border — the
          layered recipe that reads as liquid glass rather than flat translucency.
        </Text>
      </GlassCard>
    </Screen>
  );
}
