import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, Text, TextInput, View } from 'react-native';
import { type WebViewNavigation } from 'react-native-webview';
import { TypedWebView, type WebViewHandle } from '../../components/webview';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassSurface } from '../../components/glass/GlassSurface';
import { useTheme } from '../../theme/ThemeProvider';
import { describeSyncCapability, buildBrowserAdapterScript, parseBrowserMessage } from '../../features/browser/adapter';
import { addBookmark, addHistory } from '../../features/browser/storage';
import { toSearchUrl, domainOf } from '../../lib/format';
import type { RootStackParamList } from '../../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const HOME_URL = 'https://www.youtube.com';

/**
 * In-app browser. It does not bypass paywalls, DRM or embedding blocks; it
 * injects a cooperative adapter so the host can sync plain HTML5 media when a
 * page exposes it, and says so plainly when a page does not.
 */
export function BrowserScreen() {
  const navigation = useNavigation<Nav>();
  const { theme } = useTheme();
  const { colors, radii } = theme;
  const webRef = useRef<WebViewHandle>(null);
  const [address, setAddress] = useState(HOME_URL);
  const [current, setCurrent] = useState(HOME_URL);
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState(0);
  const [mediaFound, setMediaFound] = useState(false);
  const [saved, setSaved] = useState(false);

  const isYouTube = /(^|\.)youtube\.com$|(^|\.)youtu\.be$/.test(domainOf(current));
  const capability = describeSyncCapability(mediaFound, isYouTube);

  useEffect(() => {
    if (current) void addHistory(current, title || domainOf(current));
  }, [current, title]);

  const onMessage = useCallback((event: { nativeEvent: { data: string } }) => {
    const message = parseBrowserMessage(event.nativeEvent.data);
    if (!message) return;
    if (message.event === 'media-found' || message.event === 'media' || message.event === 'state') {
      if (typeof message.found === 'boolean') setMediaFound(message.found);
      else if (typeof message.src === 'string' && message.src) setMediaFound(true);
    }
  }, []);

  const onNavigation = (nav: WebViewNavigation) => {
    if (nav.url && !nav.url.startsWith('about:')) {
      setCurrent(nav.url);
      setAddress(nav.url);
      setTitle(nav.title ?? '');
    }
  };

  const go = () => {
    const target = toSearchUrl(address);
    if (!target) return;
    setAddress(target);
    webRef.current?.injectJavaScript(`window.location.href = ${JSON.stringify(target)}; true;`);
  };

  return (
    <Screen header={<GlassHeader title="Browser" subtitle={domainOf(current)} />} padded={false} bottomInset={false}>
      <View style={{ paddingHorizontal: 12, paddingTop: 8 }}>
        <GlassSurface variant="subtle" radius={radii.md} style={{ overflow: 'hidden' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, height: 44, gap: 8 }}>
            <Pressable onPress={() => webRef.current?.goBack()} hitSlop={8} accessibilityLabel="Back">
              <Text style={{ color: colors.textSecondary, fontSize: 18 }}>‹</Text>
            </Pressable>
            <Pressable onPress={() => webRef.current?.goForward()} hitSlop={8} accessibilityLabel="Forward">
              <Text style={{ color: colors.textSecondary, fontSize: 18 }}>›</Text>
            </Pressable>
            <TextInput
              value={address}
              onChangeText={setAddress}
              onSubmitEditing={go}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="go"
              selectTextOnFocus
              placeholder="Search or enter address"
              placeholderTextColor={colors.textMuted}
              style={{ flex: 1, color: colors.text, fontSize: 13 }}
            />
            <Pressable onPress={() => webRef.current?.reload()} hitSlop={8} accessibilityLabel="Reload">
              <Text style={{ color: colors.textSecondary, fontSize: 15 }}>↻</Text>
            </Pressable>
          </View>
          {progress > 0 && progress < 1 ? (
            <View style={{ height: 2, backgroundColor: colors.border }}>
              <View style={{ height: 2, width: `${progress * 100}%`, backgroundColor: colors.accent }} />
            </View>
          ) : null}
        </GlassSurface>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <View
              style={{
                width: 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: capability.supported ? colors.success : colors.warning,
              }}
            />
            <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '600' }}>{capability.label}</Text>
          </View>
          <View style={{ flex: 1 }} />
          <Pressable
            onPress={async () => {
              await addBookmark(current, title || domainOf(current));
              setSaved(true);
              setTimeout(() => setSaved(false), 1600);
            }}
            hitSlop={8}
          >
            <Text style={{ color: saved ? colors.success : colors.accent, fontSize: 11, fontWeight: '700' }}>
              {saved ? 'Saved' : '☆ Save'}
            </Text>
          </Pressable>
          <Pressable onPress={() => void Linking.openURL(current)} hitSlop={8}>
            <Text style={{ color: colors.textSecondary, fontSize: 11, fontWeight: '700' }}>Open</Text>
          </Pressable>
          <Pressable
            onPress={() =>
              navigation.navigate('CreateRoom', { mediaUrl: current, title: title || domainOf(current) })
            }
            hitSlop={8}
          >
            <Text style={{ color: colors.accent, fontSize: 11, fontWeight: '700' }}>Watch together</Text>
          </Pressable>
        </View>
      </View>

      <View style={{ flex: 1, marginTop: 8, borderTopWidth: 1, borderTopColor: colors.border, overflow: 'hidden' }}>
        <TypedWebView
          ref={webRef}
          source={{ uri: current }}
          injectedJavaScriptBeforeContentLoaded={buildBrowserAdapterScript()}
          onMessage={onMessage}
          onNavigationStateChange={onNavigation}
          onLoadProgress={({ nativeEvent }) => setProgress(nativeEvent.progress)}
          onLoadStart={() => setLoading(true)}
          onLoadEnd={() => setLoading(false)}
          javaScriptEnabled
          domStorageEnabled
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          setSupportMultipleWindows={false}
          style={{ flex: 1, backgroundColor: colors.background }}
          startInLoadingState
          renderLoading={() => (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator color={colors.accent} />
            </View>
          )}
        />
        {loading && progress >= 1 ? (
          <ActivityIndicator style={{ position: 'absolute', top: 12, right: 12 }} color={colors.accent} />
        ) : null}
      </View>

      {!capability.supported ? (
        <View style={{ paddingHorizontal: 14, paddingVertical: 8, paddingBottom: 90 }}>
          <Text style={{ color: colors.textMuted, fontSize: 10, lineHeight: 14 }}>{capability.detail}</Text>
        </View>
      ) : null}
    </Screen>
  );
}
