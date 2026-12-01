import React, { useRef, useState } from 'react';
import {
  Dimensions,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { GlassButton } from '../../components/glass/GlassButton';
import { ScreenBackground } from '../../components/glass/ScreenBackground';
import { useTheme } from '../../theme/ThemeProvider';
import { APP_TAGLINE } from '../../lib/config';
import type { RootStackParamList } from '../../navigation/types';

const { width } = Dimensions.get('window');

const PAGES = [
  {
    glyph: '▷',
    title: 'Watch in perfect sync',
    body: 'Start a room, pick a video and everyone plays the same frame at the same time — even the people who join late.',
  },
  {
    glyph: '♫',
    title: 'Listen together',
    body: 'Music rooms, shared queues and a floating player that keeps the session going while you chat.',
  },
  {
    glyph: '◍',
    title: 'Talk while it plays',
    body: 'Live chat, reactions and optional voice. No accounts to hunt for — just a room code or one tap.',
  },
];

export function OnboardingScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'Onboarding'>) {
  const { theme } = useTheme();
  const { colors, radii } = theme;
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(0);
  const scroller = useRef<ScrollViewInstance>(null);

  const onScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setIndex(Math.round(event.nativeEvent.contentOffset.x / width));
  };

  const advance = () => {
    if (index < PAGES.length - 1) {
      scroller.current?.scrollTo({ x: (index + 1) * width, animated: true });
      setIndex(index + 1);
      return;
    }
    navigation.navigate('Login');
  };

  return (
    <ScreenBackground>
      <View style={{ flex: 1, paddingTop: insets.top + 20 }}>
        <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700', letterSpacing: 2, textAlign: 'center' }}>
          SYNCWAVE
        </Text>

        <ScrollView
          ref={scroller}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={onScrollEnd}
          style={{ flex: 1 }}
        >
          {PAGES.map((page) => (
            <View key={page.title} style={{ width, paddingHorizontal: 36, justifyContent: 'center' }}>
              <View
                style={{
                  width: 96,
                  height: 96,
                  borderRadius: radii.xl,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: colors.glass,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: colors.borderStrong,
                  marginBottom: 30,
                }}
              >
                <Text style={{ fontSize: 38, color: colors.accent }}>{page.glyph}</Text>
              </View>
              <Text style={{ color: colors.text, fontSize: 30, fontWeight: '700', letterSpacing: -0.8, lineHeight: 36 }}>
                {page.title}
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 15, lineHeight: 23, marginTop: 12 }}>{page.body}</Text>
            </View>
          ))}
        </ScrollView>

        <View style={{ paddingHorizontal: 24, paddingBottom: Math.max(insets.bottom, 16) + 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginBottom: 18 }}>
            {PAGES.map((page, i) => (
              <View
                key={page.title}
                style={{
                  width: i === index ? 20 : 6,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: i === index ? colors.accent : colors.border,
                }}
              />
            ))}
          </View>
          <GlassButton label={index === PAGES.length - 1 ? 'Get started' : 'Continue'} size="lg" fullWidth onPress={advance} />
          <Text style={{ color: colors.textMuted, fontSize: 11, textAlign: 'center', marginTop: 14 }}>{APP_TAGLINE}</Text>
        </View>
      </View>
    </ScreenBackground>
  );
}
