import React, { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassChip } from '../../components/glass/GlassChip';
import { SettingRow } from '../../components/SettingRow';
import { userApi } from '../../api/endpoints';
import { useAuthStore } from '../../store/authStore';
import { useTheme } from '../../theme/ThemeProvider';
import { mergeSettings } from '../../lib/settings';
import type { RootStackParamList } from '../../navigation/types';
import type { UserSettings } from '../../types';

export function PrivacySettingsScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'PrivacySettings'>) {
  const { theme } = useTheme();
  const { colors } = theme;
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const [saving, setSaving] = useState(false);

  const settings = mergeSettings(user?.settings, {});
  const privacy = settings.privacy;

  const persist = async (patch: Partial<UserSettings['privacy']>) => {
    if (!user) return;
    const next = mergeSettings(user.settings, { privacy: { ...privacy, ...patch } });
    setUser({ ...user, settings: next });
    setSaving(true);
    try {
      const updated = await userApi.updateMe({ settings: next });
      setUser(updated);
    } catch (err) {
      setUser(user);
      Alert.alert('Could not save', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      header={<GlassHeader title="Privacy" onBack={() => navigation.goBack()} subtitle={saving ? 'Saving…' : undefined} />}
      scroll
    >
      <GlassCard style={{ marginBottom: 14 }}>
        <SettingRow
          label="Show online status"
          description="Friends see a green dot while you are connected."
          value={privacy.showOnlineStatus}
          onValueChange={(value) => persist({ showOnlineStatus: value })}
        />
        <SettingRow
          label="Show last seen"
          description="Share when you were last active."
          value={privacy.showLastSeen}
          onValueChange={(value) => persist({ showLastSeen: value })}
        />
        <SettingRow
          label="Share watch history"
          description="Let friends see what you have watched when they open your profile."
          value={privacy.shareWatchHistory}
          onValueChange={(value) => persist({ shareWatchHistory: value })}
        />
        <SettingRow
          label="Discoverable by username"
          description="Turn off to stop appearing in search."
          value={privacy.discoverableByUsername}
          onValueChange={(value) => persist({ discoverableByUsername: value })}
        />
      </GlassCard>

      <GlassCard>
        <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>Who can invite me to rooms</Text>
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
          {(['everyone', 'friends', 'nobody'] as const).map((option) => (
            <GlassChip
              key={option}
              label={option[0].toUpperCase() + option.slice(1)}
              selected={privacy.allowRoomInvitesFrom === option}
              onPress={() => persist({ allowRoomInvitesFrom: option })}
            />
          ))}
        </View>
        <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 10, lineHeight: 16 }}>
          Room codes still work for private rooms you share manually; this only controls in-app invitations.
        </Text>
      </GlassCard>
    </Screen>
  );
}
