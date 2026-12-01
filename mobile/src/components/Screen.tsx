import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenBackground } from './glass/ScreenBackground';
import { useTheme } from '../theme/ThemeProvider';

export interface ScreenProps {
  children: React.ReactNode;
  header?: React.ReactNode;
  /** Wraps the content in a vertical ScrollView. */
  scroll?: boolean;
  padded?: boolean;
  keyboard?: boolean;
  /** Adds the bottom safe-area inset (screens without the tab bar). */
  bottomInset?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  backgroundChildren?: React.ReactNode;
}

/**
 * The page frame: ambient gradient background (which the glass surfaces sample),
 * optional header, safe-area padding and keyboard handling. Using one frame
 * everywhere is what keeps the glass language consistent between screens.
 */
export function Screen({
  children,
  header,
  scroll,
  padded = true,
  keyboard,
  bottomInset = true,
  contentStyle,
  backgroundChildren,
}: ScreenProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const pad = padded ? theme.spacing(4) : 0;

  const body = scroll ? (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[
        { paddingHorizontal: pad, paddingTop: padded ? 12 : 0 },
        { paddingBottom: (bottomInset ? insets.bottom : 0) + 24 },
        contentStyle,
      ]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View
      style={[
        styles.flex,
        { paddingHorizontal: pad, paddingBottom: bottomInset ? insets.bottom : 0 },
        contentStyle,
      ]}
    >
      {children}
    </View>
  );

  return (
    <ScreenBackground>
      {backgroundChildren}
      {header}
      {keyboard ? (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
        >
          {body}
        </KeyboardAvoidingView>
      ) : (
        body
      )}
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
