import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar } from './glass/Avatar';
import { useTheme } from '../theme/ThemeProvider';
import type { User } from '../types';

export function UserRow({
  user,
  onPress,
  right,
  subtitle,
}: {
  user: Pick<User, 'id' | 'displayName' | 'username' | 'avatar'> & { isOnline?: boolean };
  onPress?: () => void;
  right?: React.ReactNode;
  subtitle?: string;
}) {
  const { theme } = useTheme();
  const { colors } = theme;

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${user.displayName} (@${user.username})`}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
    >
      <Avatar uri={user.avatar} name={user.displayName} size={44} online={user.isOnline} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: colors.text, fontSize: 15, fontWeight: '600' }}>
          {user.displayName}
        </Text>
        <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 12, marginTop: 2 }}>
          {subtitle ?? `@${user.username}`}
        </Text>
      </View>
      {right}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
});
