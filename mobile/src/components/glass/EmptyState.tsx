import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GlassButton } from './GlassButton';
import { useTheme } from '../../theme/ThemeProvider';

export function EmptyState({
  icon = '◌',
  title,
  body,
  actionLabel,
  onAction,
  compact,
}: {
  icon?: any;
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
}) {
  const { theme } = useTheme();
  const { colors } = theme;

  return (
    <View style={[styles.root, { paddingVertical: compact ? 24 : 56 }]}>
      <View
        style={{
          width: compact ? 48 : 64,
          height: compact ? 48 : 64,
          borderRadius: 999,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.glassSubtle,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          marginBottom: 14,
        }}
      >
        {typeof icon === 'string' ? (
          <Text style={{ fontSize: compact ? 18 : 24, color: colors.textMuted }}>{icon}</Text>
        ) : (
          icon
        )}
      </View>
      <Text
        style={{
          color: colors.text,
          fontSize: compact ? 15 : 17,
          fontWeight: '700',
          textAlign: 'center',
          letterSpacing: -0.2,
        }}
      >
        {title}
      </Text>
      {body ? (
        <Text
          style={{
            color: colors.textMuted,
            fontSize: 13,
            lineHeight: 19,
            textAlign: 'center',
            marginTop: 6,
            maxWidth: 300,
          }}
        >
          {body}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <View style={{ marginTop: 18 }}>
          <GlassButton label={actionLabel} onPress={onAction} size="sm" variant="secondary" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
});
