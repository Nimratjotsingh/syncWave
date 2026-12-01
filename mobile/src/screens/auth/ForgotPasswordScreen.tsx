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

export function ForgotPasswordScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'ForgotPassword'>) {
  const { theme } = useTheme();
  const { colors } = theme;
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError('Enter the email on your account.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authApi.forgotPassword(email.trim().toLowerCase());
      setSent(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen header={<GlassHeader title="Reset password" onBack={() => navigation.goBack()} />} scroll>
      {sent ? (
        <View>
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700', marginBottom: 8 }}>Check your inbox</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 14, lineHeight: 21 }}>
            If an account exists for {email.trim()}, a reset code has been sent. Codes expire after 30 minutes.
          </Text>
          <View style={{ marginTop: 20, gap: 10 }}>
            <GlassButton label="Enter reset code" fullWidth onPress={() => navigation.navigate('ResetPassword')} />
            <GlassButton label="Back to sign in" variant="secondary" fullWidth onPress={() => navigation.navigate('Login')} />
          </View>
        </View>
      ) : (
        <>
          <Text style={{ color: colors.textSecondary, fontSize: 14, lineHeight: 21, marginBottom: 20 }}>
            Enter your account email and we will send a code to reset your password.
          </Text>
          <GlassInput
            label="Email"
            value={email}
            onChangeText={(value) => {
              setEmail(value);
              setError(null);
            }}
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
          />
          {error ? <Text style={{ color: colors.danger, fontSize: 13, marginTop: 10 }}>{error}</Text> : null}
          <View style={{ marginTop: 18 }}>
            <GlassButton label="Send reset code" fullWidth loading={busy} onPress={submit} />
          </View>
        </>
      )}
    </Screen>
  );
}
