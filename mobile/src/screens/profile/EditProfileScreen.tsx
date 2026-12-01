import React, { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassInput } from '../../components/glass/GlassInput';
import { GlassButton } from '../../components/glass/GlassButton';
import { Avatar } from '../../components/glass/Avatar';
import { userApi } from '../../api/endpoints';
import { useAuthStore } from '../../store/authStore';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';

export function EditProfileScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'EditProfile'>) {
  const { theme } = useTheme();
  const { colors } = theme;
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);

  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [avatar, setAvatar] = useState<string | undefined>(user?.avatar);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pickAvatar = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Photo access needed', 'Allow photo access in system settings to change your avatar.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setUploading(true);
    try {
      const uploaded = await userApi.uploadAvatar({
        uri: asset.uri,
        name: asset.fileName ?? `avatar-${Date.now()}.jpg`,
        type: asset.mimeType ?? 'image/jpeg',
      });
      setAvatar(uploaded.avatar);
      if (user) setUser({ ...user, avatar: uploaded.avatar });
    } catch (err) {
      Alert.alert('Upload failed', (err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (displayName.trim().length < 2) return setError('Display name must be at least 2 characters.');
    setBusy(true);
    setError(null);
    try {
      const updated = await userApi.updateMe({
        displayName: displayName.trim(),
        bio: bio.trim(),
        avatar,
      });
      setUser(updated);
      navigation.goBack();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen header={<GlassHeader title="Edit profile" onBack={() => navigation.goBack()} />} scroll>
      <View style={{ alignItems: 'center', marginBottom: 22 }}>
        <Pressable onPress={pickAvatar} accessibilityLabel="Change avatar">
          <Avatar uri={avatar} name={displayName || user?.username} size={92} ring />
          <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '700', textAlign: 'center', marginTop: 8 }}>
            {uploading ? 'Uploading…' : 'Change photo'}
          </Text>
        </Pressable>
      </View>

      <View style={{ gap: 14 }}>
        <GlassInput
          label="Display name"
          value={displayName}
          onChangeText={setDisplayName}
          maxLength={40}
          placeholder="Your name"
        />
        <GlassInput
          label="Bio"
          value={bio}
          onChangeText={setBio}
          maxLength={160}
          multiline
          placeholder="A line about you"
          hint={`${bio.length}/160`}
        />
        <GlassInput label="Username" value={`@${user?.username ?? ''}`} editable={false} hint="Usernames cannot be changed yet." />
      </View>

      {error ? <Text style={{ color: colors.danger, fontSize: 13, marginTop: 12 }}>{error}</Text> : null}

      <View style={{ marginTop: 22 }}>
        <GlassButton label="Save changes" size="lg" fullWidth loading={busy} onPress={save} />
      </View>
    </Screen>
  );
}
