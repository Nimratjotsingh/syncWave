import React, { useState } from 'react';
import { Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassInput } from '../../components/glass/GlassInput';
import { GlassButton } from '../../components/glass/GlassButton';
import { authApi } from '../../api/endpoints';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';

export function ResetPasswordScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'ResetPassword'>) {
  const { theme } = useTheme();
  const { colors } = theme;
  const [token, setToken] = useState(route.params?.token ?? '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!token.trim()) return setError('Enter the reset code from your email.');
    if (password.length < 8) return setError('Use at least 8 characters.');
    if (password !== confirm) return setError('Passwords do not match.');
    setBusy(true);
    setError(null);
    try {
      await authApi.resetPassword(token.trim(), password);
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen header={<GlassHeader title="New password" onBack={() => navigation.goBack()} />} scroll>
      {done ? (
        <View>
          <Text style={{ color: colors.success, fontSize: 18, fontWeight: '700', marginBottom: 8 }}>Password updated</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 14, lineHeight: 21 }}>
            All other sessions were signed out for your safety.
          </Text>
          <View style={{ marginTop: 20 }}>
            <GlassButton label="Sign in" fullWidth onPress={() => navigation.navigate('Login')} />
          </View>
        </View>
      ) : (
        <>
          <View style={{ gap: 14 }}>
            <GlassInput
              label="Reset code"
              value={token}
              onChangeText={setToken}
              placeholder="Paste the code"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <GlassInput
              label="New password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              secureToggle
              autoCapitalize="none"
              textContentType="newPassword"
            />
            <GlassInput
              label="Confirm password"
              value={confirm}
              onChangeText={setConfirm}
              secureTextEntry
              secureToggle
              autoCapitalize="none"
              onSubmitEditing={submit}
              returnKeyType="go"
            />
          </View>
          {error ? <Text style={{ color: colors.danger, fontSize: 13, marginTop: 10 }}>{error}</Text> : null}
          <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 12 }}>
            Signing in again will be required on every device.
          </Text>
          <View style={{ marginTop: 18 }}>
            <GlassButton label="Update password" fullWidth loading={busy} onPress={submit} />
          </View>
        </>
      )}
    </Screen>
  );
}
