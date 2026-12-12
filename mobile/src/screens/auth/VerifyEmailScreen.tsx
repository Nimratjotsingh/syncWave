import React, { useState } from 'react';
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
  const [email, setEmail] = useState(route.params?.email ?? '');
  const [code, setCode] = useState('');
  const [status, setStatus] = useState<'idle' | 'working' | 'verified' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);

  const verify = async () => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = code.trim();
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setMessage('Enter the email you signed up with.');
      return;
    }
    if (!/^\d{6}$/.test(cleanCode)) {
      setMessage('Enter the 6-digit code from your email.');
      return;
    }
    setStatus('working');
    setMessage(null);
    try {
      await authApi.verifyEmail(cleanEmail, cleanCode);
      setStatus('verified');
      setMessage('Your email is verified. Sign in to continue.');
    } catch (err) {
      setStatus('error');
      setMessage((err as Error).message);
    }
  };

  const resend = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setMessage('Enter the email you signed up with.');
      return;
    }
    try {
      await authApi.resendVerification(cleanEmail);
      setStatus('idle');
      setMessage('A new code is on its way. Check your inbox.');
    } catch (err) {
      setMessage((err as Error).message);
    }
  };

  return (
    <Screen header={<GlassHeader title="Verify email" onBack={() => navigation.goBack()} />} scroll>
      <Text style={{ color: colors.textSecondary, fontSize: 14, lineHeight: 21, marginBottom: 20 }}>
        We sent a 6-digit code to your email. Enter it below to confirm your address, then sign in.
      </Text>

      <View style={{ gap: 14 }}>
        <GlassInput
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
        />
        <GlassInput
          label="Verification code"
          value={code}
          onChangeText={setCode}
          placeholder="123456"
          keyboardType="number-pad"
          maxLength={6}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>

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
        {status === 'verified' ? (
          <GlassButton label="Sign in" fullWidth onPress={() => navigation.navigate('Login')} />
        ) : (
          <GlassButton
            label="Verify email"
            fullWidth
            loading={status === 'working'}
            onPress={verify}
          />
        )}
        <GlassButton label="Resend code" variant="secondary" fullWidth onPress={resend} />
      </View>
    </Screen>
  );
}
