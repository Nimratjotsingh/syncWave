import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassInput } from '../../components/glass/GlassInput';
import { GlassButton } from '../../components/glass/GlassButton';
import { ApiError } from '../../api/client';
import { useAuthStore } from '../../store/authStore';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';

export function LoginScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'Login'>) {
  const { theme } = useTheme();
  const { colors } = theme;
  const signIn = useAuthStore((s) => s.signIn);
  const busy = useAuthStore((s) => s.busy);
  const error = useAuthStore((s) => s.error);
  const clearError = useAuthStore((s) => s.clearError);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const submit = async () => {
    if (!email.trim() || !password) {
      setLocalError('Enter your email and password.');
      return;
    }
    setLocalError(null);
    try {
      await signIn(email, password);
    } catch (err) {
      // An unverified account gets a code screen instead of a session.
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') {
        const details = err.details as { email?: string } | undefined;
        navigation.navigate('VerifyEmail', { email: details?.email ?? email.trim().toLowerCase() });
        return;
      }
      /* store holds the message */
    }
  };

  return (
    <Screen header={<GlassHeader title="Welcome back" onBack={() => navigation.goBack()} />} scroll>
      <Text style={{ color: colors.textMuted, fontSize: 14, marginBottom: 24 }}>
        Sign in to pick up your rooms and chats where you left off.
      </Text>

      <View style={{ gap: 14 }}>
        <GlassInput
          label="Email"
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            clearError();
          }}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
        />
        <GlassInput
          label="Password"
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            clearError();
          }}
          placeholder="Your password"
          secureTextEntry
          secureToggle
          autoCapitalize="none"
          autoComplete="password"
          textContentType="password"
          onSubmitEditing={submit}
          returnKeyType="go"
        />
      </View>

      {localError || error ? (
        <Text style={{ color: colors.danger, fontSize: 13, marginTop: 12 }}>{localError ?? error}</Text>
      ) : null}

      <View style={{ marginTop: 22 }}>
        <GlassButton label="Sign in" size="lg" fullWidth loading={busy} onPress={submit} />
      </View>

      <Pressable onPress={() => navigation.navigate('ForgotPassword')} style={{ marginTop: 16, alignItems: 'center' }}>
        <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '600' }}>Forgot your password?</Text>
      </Pressable>

      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 32 }}>
        <Text style={{ color: colors.textMuted, fontSize: 13 }}>New to SyncWave?</Text>
        <Pressable onPress={() => navigation.navigate('Register')}>
          <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '700' }}>Create an account</Text>
        </Pressable>
      </View>
    </Screen>
  );
}
