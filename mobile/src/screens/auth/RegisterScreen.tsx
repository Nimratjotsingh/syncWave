import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassInput } from '../../components/glass/GlassInput';
import { GlassButton } from '../../components/glass/GlassButton';
import { useAuthStore } from '../../store/authStore';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';

const USERNAME_RE = /^[a-z0-9_]{3,24}$/;

export function RegisterScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'Register'>) {
  const { theme } = useTheme();
  const { colors } = theme;
  const register = useAuthStore((s) => s.register);
  const busy = useAuthStore((s) => s.busy);
  const error = useAuthStore((s) => s.error);
  const clearError = useAuthStore((s) => s.clearError);

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const passwordChecks = useMemo(
    () => [
      { label: '8+ characters', ok: password.length >= 8 },
      { label: 'A number', ok: /\d/.test(password) },
      { label: 'Upper and lower case', ok: /[a-z]/.test(password) && /[A-Z]/.test(password) },
    ],
    [password],
  );

  const submit = async () => {
    const cleanName = displayName.trim();
    const cleanUser = username.trim().toLowerCase();
    if (cleanName.length < 2) return setLocalError('Enter a display name.');
    if (!USERNAME_RE.test(cleanUser)) return setLocalError('Usernames are 3–24 characters: letters, numbers, underscore.');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setLocalError('Enter a valid email address.');
    if (passwordChecks.some((check) => !check.ok)) return setLocalError('Your password is not strong enough yet.');
    if (password !== confirm) return setLocalError('Passwords do not match.');

    setLocalError(null);
    try {
      const pending = await register({
        email: email.trim().toLowerCase(),
        password,
        username: cleanUser,
        displayName: cleanName,
      });
      navigation.navigate('VerifyEmail', { email: pending.email });
    } catch {
      /* store holds the message */
    }
  };

  return (
    <Screen header={<GlassHeader title="Create account" onBack={() => navigation.goBack()} />} scroll>
      <View style={{ gap: 14 }}>
        <GlassInput
          label="Display name"
          value={displayName}
          onChangeText={setDisplayName}
          placeholder="How friends see you"
          autoCapitalize="words"
          textContentType="name"
        />
        <GlassInput
          label="Username"
          value={username}
          onChangeText={(value) => {
            setUsername(value);
            clearError();
          }}
          placeholder="lowercase_handle"
          autoCapitalize="none"
          autoCorrect={false}
          hint="3–24 letters, numbers or underscore"
        />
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
          onChangeText={setPassword}
          placeholder="Choose a strong password"
          secureTextEntry
          secureToggle
          autoCapitalize="none"
          textContentType="newPassword"
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {passwordChecks.map((check) => (
            <Text key={check.label} style={{ color: check.ok ? colors.success : colors.textMuted, fontSize: 11, fontWeight: '600' }}>
              {check.ok ? '✓' : '○'} {check.label}
            </Text>
          ))}
        </View>
        <GlassInput
          label="Confirm password"
          value={confirm}
          onChangeText={setConfirm}
          placeholder="Repeat your password"
          secureTextEntry
          secureToggle
          autoCapitalize="none"
          textContentType="newPassword"
          onSubmitEditing={submit}
          returnKeyType="go"
        />
      </View>

      {localError || error ? (
        <Text style={{ color: colors.danger, fontSize: 13, marginTop: 12 }}>{localError ?? error}</Text>
      ) : null}

      <View style={{ marginTop: 22 }}>
        <GlassButton label="Create account" size="lg" fullWidth loading={busy} onPress={submit} />
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 26 }}>
        <Text style={{ color: colors.textMuted, fontSize: 13 }}>Already have an account?</Text>
        <Pressable onPress={() => navigation.navigate('Login')}>
          <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '700' }}>Sign in</Text>
        </Pressable>
      </View>
    </Screen>
  );
}
