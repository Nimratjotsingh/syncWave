import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { useTheme } from '../../theme/ThemeProvider';

export interface AvatarProps {
  uri?: string | null;
  name?: string | null;
  size?: number;
  online?: boolean;
  ring?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Shows a small "+N" bubble instead of presence. */
  badge?: string | number;
}

const PALETTE = ['#6E9BFF', '#FF8AB3', '#5AD1B4', '#F5C451', '#B78CFF', '#FF9F6B'];

function colorFor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) % 997;
  return PALETTE[hash % PALETTE.length];
}

export function Avatar({ uri, name, size = 44, online, ring, style, badge }: AvatarProps) {
  const { theme } = useTheme();
  const { colors } = theme;
  const [failed, setFailed] = useState(false);
  const initials = useMemo(() => {
    const source = (name ?? '?').trim();
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return source.slice(0, 2).toUpperCase();
  }, [name]);

  const bg = useMemo(() => colorFor(name ?? 'syncwave'), [name]);

  return (
    <View style={[{ width: size, height: size }, style]}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: bg,
          borderWidth: ring ? 2 : StyleSheet.hairlineWidth,
          borderColor: ring ? colors.accent : colors.border,
        }}
      >
        {uri && !failed ? (
          <Image
            source={{ uri }}
            style={{ width: '100%', height: '100%' }}
            contentFit="cover"
            transition={180}
            onError={() => setFailed(true)}
            accessibilityLabel={`${name ?? 'User'} avatar`}
          />
        ) : (
          <Text style={{ color: '#0B0C10', fontWeight: '700', fontSize: size * 0.34 }}>{initials}</Text>
        )}
      </View>
      {online ? (
        <View
          style={{
            position: 'absolute',
            right: 0,
            bottom: 0,
            width: Math.max(10, size * 0.26),
            height: Math.max(10, size * 0.26),
            borderRadius: size,
            backgroundColor: colors.online,
            borderWidth: 2,
            borderColor: colors.background,
          }}
        />
      ) : null}
      {badge !== undefined ? (
        <View
          style={{
            position: 'absolute',
            right: -2,
            bottom: -2,
            minWidth: size * 0.4,
            height: size * 0.4,
            borderRadius: size,
            backgroundColor: colors.text,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 4,
          }}
        >
          <Text style={{ color: colors.textInverse, fontSize: size * 0.2, fontWeight: '700' }}>{badge}</Text>
        </View>
      ) : null}
    </View>
  );
}
