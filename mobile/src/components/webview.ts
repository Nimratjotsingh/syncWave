import type { ComponentProps, ComponentType, RefAttributes } from 'react';
import { WebView } from 'react-native-webview';

/**
 * react-native-webview 14 declares `WebView` as a plain function component, so
 * its imperative handle (the native view methods) is untyped and passing a ref
 * fails to type-check. Re-attach the handle type here; the runtime component is
 * the same one the library exports.
 */
export type WebViewHandle = {
  injectJavaScript: (script: string) => void;
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
};

type WebViewProps = ComponentProps<typeof WebView>;

export const TypedWebView = WebView as unknown as ComponentType<
  WebViewProps & RefAttributes<WebViewHandle>
>;
