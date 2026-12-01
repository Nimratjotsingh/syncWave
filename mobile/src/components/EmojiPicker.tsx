import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

export const QUICK_REACTIONS = ['❤️', '😂', '😮', '😢', '🔥', '👏', '💯', '🎉'];

const GROUPS: { title: string; emojis: string[] }[] = [
  { title: 'Reactions', emojis: QUICK_REACTIONS },
  { title: 'Faces', emojis: ['😀', '😁', '😅', '🙂', '😉', '😍', '🤩', '😎', '🤔', '😴', '😡', '🤯', '🥳', '😇'] },
  { title: 'Gestures', emojis: ['👍', '👎', '👋', '🙌', '🤝', '🙏', '💪', '✌️', '👀', '🤙'] },
  { title: 'Symbols', emojis: ['✨', '⭐', '💫', '💥', '🎵', '🎬', '🍿', '☕', '🌙', '⚡'] },
];

export function EmojiPicker({
  onSelect,
  columns = 8,
}: {
  onSelect: (emoji: string) => void;
  columns?: number;
}) {
  const { theme } = useTheme();
  const { colors } = theme;

  return (
    <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
      {GROUPS.map((group) => (
        <View key={group.title} style={{ marginBottom: 14 }}>
          <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>
            {group.title}
          </Text>
          <View style={styles.grid}>
            {group.emojis.map((emoji) => (
              <Pressable
                key={emoji}
                accessibilityRole="button"
                accessibilityLabel={`React with ${emoji}`}
                onPress={() => onSelect(emoji)}
                style={({ pressed }) => [
                  styles.cell,
                  {
                    width: `${100 / columns}%`,
                    backgroundColor: pressed ? colors.glassStrong : 'transparent',
                    borderRadius: theme.radii.sm,
                  },
                ]}
              >
                <Text style={{ fontSize: 22 }}>{emoji}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
});
