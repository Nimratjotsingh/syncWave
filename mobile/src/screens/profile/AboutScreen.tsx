import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { useTheme } from '../../theme/ThemeProvider';
import { APP_NAME, APP_TAGLINE, API_ORIGIN } from '../../lib/config';
import type { RootStackParamList } from '../../navigation/types';

export function AboutScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'About'>) {
  const { theme } = useTheme();
  const { colors } = theme;
  const version = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <Screen header={<GlassHeader title="About" onBack={() => navigation.goBack()} />} scroll>
      <GlassCard glow style={{ marginBottom: 14 }}>
        <Text style={{ color: colors.text, fontSize: 24, fontWeight: '700', letterSpacing: -0.5 }}>{APP_NAME}</Text>
        <Text style={{ color: colors.textMuted, fontSize: 13, marginTop: 2 }}>{APP_TAGLINE}</Text>
        <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 10 }}>
          Version {version} · {Platform.OS}
        </Text>
      </GlassCard>

      <GlassCard style={{ marginBottom: 14 }}>
        <Text style={styles.title(colors.text)}>Playback without API keys</Text>
        <Text style={styles.body(colors.textSecondary)}>
          Video and audio play through the official YouTube embedded player, which needs no developer key. SyncWave never
          downloads, proxies, records or strips streams; ads, DRM and regional restrictions are preserved exactly as
          YouTube serves them.
        </Text>
        <Text style={[styles.body(colors.textMuted), { marginTop: 10 }]}>
          Discovery uses YouTube's public search and trending data through the backend. If a video cannot be embedded,
          the player tells you and offers to open it on YouTube instead.
        </Text>
      </GlassCard>

      <GlassCard style={{ marginBottom: 14 }}>
        <Text style={styles.title(colors.text)}>How sync works</Text>
        <Text style={styles.body(colors.textSecondary)}>
          The server stores an authoritative playback snapshot: state, position, speed and a revision number. Clients
          derive the live position from that snapshot and their own clock, then reconcile small drift instead of
          re-broadcasting every second. Only the host (or a moderator, if the room allows it) can change playback.
        </Text>
      </GlassCard>

      <GlassCard>
        <Text style={styles.title(colors.text)}>Session</Text>
        <Text style={styles.body(colors.textMuted)}>Server: {API_ORIGIN}</Text>
        <Text style={[styles.body(colors.textMuted), { marginTop: 6 }]}>
          Tokens are stored in the device keychain. Refresh tokens rotate and are hashed on the server; signing out of all
          devices revokes every session immediately.
        </Text>
      </GlassCard>
    </Screen>
  );
}

const styles = {
  title: (color: string) => ({ color, fontSize: 14, fontWeight: '700' as const, marginBottom: 6 }),
  body: (color: string) => ({ color, fontSize: 12, lineHeight: 18 }),
};
