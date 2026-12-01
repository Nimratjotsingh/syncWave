import 'react-native-gesture-handler';
import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as ScreenOrientation from 'expo-screen-orientation';
import { QueryClientProvider } from '@tanstack/react-query';
import type { Socket } from 'socket.io-client';
import { ThemeProvider, useTheme } from './src/theme/ThemeProvider';
import { queryClient } from './src/api/queryClient';
import { useAuthStore } from './src/store/authStore';
import { attachEventBridge } from './src/realtime/eventBridge';
import { getSocket, subscribeConnection } from './src/realtime/socket';
import { RootNavigator } from './src/navigation/RootNavigator';

/** Attaches the single global socket listener set once the socket exists. */
function useSocketBridge() {
  const attached = useRef<Socket | null>(null);

  useEffect(() => {
    const ensure = () => {
      const socket = getSocket();
      if (!socket || socket === attached.current) return;
      attached.current = socket;
      attachEventBridge(socket, queryClient);
    };
    ensure();
    const unsubscribe = subscribeConnection(ensure);
    return unsubscribe;
  }, []);
}

function Shell() {
  const { scheme } = useTheme();
  const bootstrap = useAuthStore((s) => s.bootstrap);

  useSocketBridge();

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  // The manifest allows rotation so the watch-party player can go fullscreen in
  // landscape; every other screen stays portrait.
  useEffect(() => {
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => undefined);
  }, []);

  return (
    <View style={styles.root}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <RootNavigator />
    </View>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <Shell />
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
