import React, { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassInput } from '../../components/glass/GlassInput';
import { GlassButton } from '../../components/glass/GlassButton';
import { GlassCard } from '../../components/glass/GlassCard';
import { roomApi } from '../../api/endpoints';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';

export function JoinRoomScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'JoinRoom'>) {
  const { theme } = useTheme();
  const { colors } = theme;
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const join = async () => {
    const clean = code.trim().toUpperCase();
    if (clean.length < 4) return setError('Enter the room code your host shared.');
    setBusy(true);
    setError(null);
    try {
      const result = await roomApi.joinByCode(clean);
      navigation.replace('WatchParty', { roomId: result.room.id });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen header={<GlassHeader title="Join a room" onBack={() => navigation.goBack()} />} scroll>
      <Text style={{ color: colors.textSecondary, fontSize: 14, lineHeight: 21, marginBottom: 20 }}>
        Ask the host for the room code. If the room is public you can also find it in Discover.
      </Text>

      <GlassInput
        label="Room code"
        value={code}
        onChangeText={(value) => {
          setCode(value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
          setError(null);
        }}
        placeholder="ABCD12"
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={12}
        onSubmitEditing={join}
        returnKeyType="go"
      />

      {error ? <Text style={{ color: colors.danger, fontSize: 13, marginTop: 10 }}>{error}</Text> : null}

      <View style={{ marginTop: 18 }}>
        <GlassButton label="Join room" size="lg" fullWidth loading={busy} onPress={join} />
      </View>

      <GlassCard style={{ marginTop: 24 }}>
        <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>No code?</Text>
        <Text style={{ color: colors.textMuted, fontSize: 12, lineHeight: 18, marginTop: 4 }}>
          Public rooms are listed in Watch. Private rooms need a code or an in-app invite from someone already inside.
        </Text>
        <View style={{ marginTop: 12 }}>
          <GlassButton label="Browse public rooms" size="sm" variant="secondary" onPress={() => navigation.navigate('Main')} />
        </View>
      </GlassCard>
    </Screen>
  );
}
