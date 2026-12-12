import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WifiOff } from 'lucide-react-native';
import { useTheme } from '../theme/ThemeProvider';
import type { ConnectionStatus } from '../hooks/useConnectionStatus';

/** Shown above content whenever the realtime socket is not connected. */
export function ConnectionBanner({ status }: { status: ConnectionStatus }) {
  const { theme } = useTheme();
  const { colors } = theme;

  if (status === 'connected') return null;

  const label =
    status === 'reconnecting'
      ? 'Connection lost — reconnecting…'
      : 'You are offline — messages and playback will resume automatically.';

  return (
    <View style={[styles.root, { backgroundColor: colors.dangerSoft, borderBottomColor: colors.border }]}>
      <WifiOff size={14} color={colors.danger} />
      <Text style={{ color: colors.danger, fontSize: 11, fontWeight: '600', flex: 1 }}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
