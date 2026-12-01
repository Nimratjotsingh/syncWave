import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { GlassSurface } from './GlassSurface';
import { useTheme } from '../../theme/ThemeProvider';

const ICONS: Record<string, string> = {
  Home: '◎',
  Chats: '◍',
  Watch: '▷',
  Browser: '⌘',
  Profile: '◐',
};

export function GlassTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { colors, radii } = theme;

  return (
    <View style={{ paddingBottom: Math.max(insets.bottom, 10), paddingHorizontal: 16 }}>
      <GlassSurface variant="bar" radius={radii.pill} intensity={42} style={styles.bar}>
        <View style={styles.row}>
          {state.routes.map((route, index) => {
            const focused = state.index === index;
            const options = descriptors[route.key]?.options;
            const label = (options?.tabBarLabel as string) ?? route.name;
            return (
              <TabItem
                key={route.key}
                label={label}
                icon={ICONS[route.name] ?? '•'}
                focused={focused}
                badge={options?.tabBarBadge}
                onPress={() => {
                  void Haptics.selectionAsync();
                  const event = navigation.emit({
                    type: 'tabPress',
                    target: route.key,
                    canPreventDefault: true,
                  });
                  if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
                }}
              />
            );
          })}
        </View>
      </GlassSurface>
    </View>
  );
}

function TabItem({
  label,
  icon,
  focused,
  badge,
  onPress,
}: {
  label: string;
  icon: string;
  focused: boolean;
  badge?: string | number;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const { colors, radii } = theme;
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      onPress={onPress}
      onPressIn={() => {
        scale.value = withSpring(0.94, { damping: 16 });
      }}
      onPressOut={() => {
        scale.value = withSpring(1, { damping: 16 });
      }}
      style={styles.item}
    >
      <Animated.View
        style={[
          animated,
          {
            alignItems: 'center',
            justifyContent: 'center',
            paddingVertical: 6,
            paddingHorizontal: focused ? 14 : 8,
            borderRadius: radii.pill,
            backgroundColor: focused ? colors.accentSoft : 'transparent',
          },
        ]}
      >
        <View style={{ alignItems: 'center' }}>
          <Text style={{ fontSize: 17, color: focused ? colors.accent : colors.textMuted }}>{icon}</Text>
          {badge ? (
            <View
              style={{
                position: 'absolute',
                top: -2,
                right: -10,
                minWidth: 14,
                height: 14,
                borderRadius: 7,
                paddingHorizontal: 3,
                backgroundColor: colors.danger,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: '#fff', fontSize: 9, fontWeight: '700' }}>{badge}</Text>
            </View>
          ) : null}
        </View>
        <Text
          numberOfLines={1}
          style={{
            marginTop: 2,
            fontSize: focused ? 10 : 9,
            fontWeight: focused ? '700' : '500',
            color: focused ? colors.accent : colors.textMuted,
          }}
        >
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingVertical: 6, paddingHorizontal: 6 },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
