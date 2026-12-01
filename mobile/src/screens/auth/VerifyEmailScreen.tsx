import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassButton } from '../../components/glass/GlassButton';
import { GlassInput } from '../../components/glass/GlassInput';
import { authApi } from '../../api/endpoints';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';

export function VerifyEmailScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'VerifyEmail'>) {
  const { theme } = useTheme();
  const { colors } = theme;
  const [token, setToken] = useState(route.params?.token ?? '');
  const [status, setStatus] = useState<'idle' | 'working' | 'verified' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);

  const verify = async (value: string) => {
    if (!value.trim()) {
      setMessage('Paste the verification code from your email.');
      return;
    }
    setStatus('working');
    setMessage(null);
    try {
      await authApi.verifyEmail(value.trim());
      setStatus('verified');
      setMessage('Your email is verified.');
    } catch (err) {
      setStatus('error');
      setMessage((err as Error).message);
    }
  };

  useEffect(() => {
    if (route.params?.token) void verify(route.params.token);
    // Verification runs once for the token that opened the screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Screen header={<GlassHeader title="Verify email" onBack={() => navigation.goBack()} />} scroll>
      <Text style={{ color: colors.textSecondary, fontSize: 14, lineHeight: 21, marginBottom: 20 }}>
        We sent a verification code to your email. Paste it below to confirm your address. You can keep using SyncWave
        while you wait.
      </Text>

      <GlassInput
        label="Verification code"
        value={token}
        onChangeText={setToken}
        placeholder="Paste the code"
        autoCapitalize="none"
        autoCorrect={false}
      />

      {message ? (
        <Text
          style={{
            color: status === 'verified' ? colors.success : status === 'error' ? colors.danger : colors.textMuted,
            fontSize: 13,
            marginTop: 12,
          }}
        >
          {message}
        </Text>
      ) : null}

      <View style={{ marginTop: 18, gap: 10 }}>
        <GlassButton
          label={status === 'verified' ? 'Verified' : 'Verify email'}
          fullWidth
          loading={status === 'working'}
          disabled={status === 'verified'}
          onPress={() => verify(token)}
        />
        <GlassButton
          label="Resend email"
          variant="secondary"
          fullWidth
          onPress={async () => {
            try {
              await authApi.resendVerification();
              setMessage('A new verification email is on its way.');
            } catch (err) {
              setMessage((err as Error).message);
            }
          }}
        />
      </View>
    </Screen>
  );
}
