import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassButton } from '../../components/glass/GlassButton';
import { GlassInput } from '../../components/glass/GlassInput';
import { GlassModal } from '../../components/glass/GlassModal';
import { SettingRow } from '../../components/SettingRow';
import { authApi, userApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { useAuthStore } from '../../store/authStore';
import { useTheme } from '../../theme/ThemeProvider';
import { mergeSettings } from '../../lib/settings';
import { formatRelative } from '../../lib/format';
import type { RootStackParamList } from '../../navigation/types';
import type { UserSettings } from '../../types';

export function SettingsScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'Settings'>) {
  const { theme, blurEnabled, setBlurEnabled } = useTheme();
  const { colors } = theme;
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const signOut = useAuthStore((s) => s.signOut);

  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);

  const settings = mergeSettings(user?.settings, {});
  const sessions = useQuery({ queryKey: ['auth', 'sessions'], queryFn: authApi.sessions });

  const persist = async (patch: Partial<UserSettings>) => {
    if (!user) return;
    const next = mergeSettings(user.settings, patch);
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

  const notifications = settings.notifications;

  return (
    <Screen header={<GlassHeader title="Settings" onBack={() => navigation.goBack()} subtitle={saving ? 'Saving…' : undefined} />} scroll>
      <GlassCard style={{ marginBottom: 14 }}>
        <Text style={styles.section(colors.textMuted)}>NOTIFICATIONS</Text>
        <SettingRow
          label="Messages"
          value={notifications.messages}
          onValueChange={(value) => persist({ notifications: { ...notifications, messages: value } })}
        />
        <SettingRow
          label="Friend requests"
          value={notifications.friendRequests}
          onValueChange={(value) => persist({ notifications: { ...notifications, friendRequests: value } })}
        />
        <SettingRow
          label="Room invites"
          value={notifications.roomInvites}
          onValueChange={(value) => persist({ notifications: { ...notifications, roomInvites: value } })}
        />
        <SettingRow
          label="Room activity"
          description="When people join or the queue changes in rooms you host."
          value={notifications.roomActivity}
          onValueChange={(value) => persist({ notifications: { ...notifications, roomActivity: value } })}
        />
        <SettingRow
          label="Push notifications"
          description="Registering this device requires a development build with a push token provider."
          value={notifications.pushEnabled}
          onValueChange={(value) => persist({ notifications: { ...notifications, pushEnabled: value } })}
        />
      </GlassCard>

      <GlassCard style={{ marginBottom: 14 }}>
        <Text style={styles.section(colors.textMuted)}>APPEARANCE & PRIVACY</Text>
        <SettingRow
          label="Glass blur"
          description="Turn off on older devices to keep scrolling smooth."
          value={blurEnabled}
          onValueChange={setBlurEnabled}
        />
        <SettingRow label="Theme" rightText={theme.scheme === 'dark' ? 'Dark' : 'Light'} onPress={() => navigation.navigate('ThemeSettings')} />
        <SettingRow label="Privacy" onPress={() => navigation.navigate('PrivacySettings')} />
        <SettingRow label="Notifications inbox" onPress={() => navigation.navigate('Notifications')} />
        <SettingRow label="About SyncWave" onPress={() => navigation.navigate('About')} />
      </GlassCard>

      <GlassCard style={{ marginBottom: 14 }}>
        <Text style={styles.section(colors.textMuted)}>SESSIONS</Text>
        {sessions.isLoading ? (
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>Loading sessions…</Text>
        ) : sessions.data?.items.length ? (
          sessions.data.items.map((session) => (
            <View key={session.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontSize: 13, fontWeight: '500' }} numberOfLines={1}>
                  {session.userAgent ? session.userAgent.split(')')[0].slice(0, 42) : 'Unknown device'}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                  Signed in {formatRelative(session.createdAt)} ago · expires {formatRelative(session.expiresAt)}
                </Text>
              </View>
              <GlassButton
                label="Revoke"
                size="sm"
                variant="ghost"
                onPress={async () => {
                  try {
                    await authApi.revokeSession(session.id);
                    await sessions.refetch();
                  } catch (err) {
                    Alert.alert('Could not revoke', (err as Error).message);
                  }
                }}
              />
            </View>
          ))
        ) : (
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>No active sessions reported.</Text>
        )}
        <View style={{ marginTop: 10 }}>
          <GlassButton
            label="Sign out of all devices"
            variant="secondary"
            size="sm"
            onPress={() => {
              Alert.alert('Sign out everywhere?', 'Every device, including this one, will be signed out.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Sign out', style: 'destructive', onPress: () => void signOut(true) },
              ]);
            }}
          />
        </View>
      </GlassCard>

      <GlassCard>
        <Text style={styles.section(colors.textMuted)}>DANGER ZONE</Text>
        <Text style={{ color: colors.textMuted, fontSize: 12, lineHeight: 18, marginBottom: 12 }}>
          Deleting your account removes your profile, friendships, messages and room memberships. This cannot be undone.
        </Text>
        <GlassButton label="Delete account" variant="danger" size="sm" onPress={() => setConfirmDelete(true)} />
      </GlassCard>

      <GlassModal
        visible={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete your account?"
        description="Enter your password to confirm. All data tied to this account is removed permanently."
        confirmLabel="Delete forever"
        destructive
        loading={deleting}
        onConfirm={async () => {
          if (!password) return;
          setDeleting(true);
          try {
            await userApi.deleteAccount(password);
            setConfirmDelete(false);
            setPassword('');
            await signOut(true);
          } catch (err) {
            Alert.alert('Could not delete account', (err as Error).message);
          } finally {
            setDeleting(false);
          }
        }}
      >
        <GlassInput
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          secureToggle
          autoCapitalize="none"
        />
      </GlassModal>
    </Screen>
  );
}

const styles = {
  section: (color: string) =>
    ({
      color,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 1,
      marginBottom: 4,
    }) as const,
};
