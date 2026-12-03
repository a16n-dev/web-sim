import { Stack, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useRef, useState, type ComponentType, type Ref } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import RNWebView, { type WebViewMessageEvent, type WebViewNavigation, type WebViewProps } from 'react-native-webview';

import { guides } from '@/data/trips';
import { useFeedback } from '@/lib/feedback';
import { guidePage } from '@/lib/guide-page';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';

// react-native-webview's class types don't check against React Native 0.88's types; the component itself is fine.
const WebView = RNWebView as unknown as ComponentType<WebViewProps & { ref?: Ref<RNWebView> }>;

/**
 * A city guide in a WebView, in two modes. "Guide" is the app's own page (HTML with a base URL) that talks to the
 * app over the bridge. "Web" is a real site, with a progress bar and back / forward driven by
 * `onNavigationStateChange`. A link to the site from the guide is caught by `onShouldStartLoadWithRequest` and
 * switches modes, as an app keeps its content page from navigating away.
 */
export default function GuideScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const guide = guides.find((item) => item.slug === slug) ?? guides[0];
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const feedback = useFeedback();
  const { session } = useSession();
  const ref = useRef<RNWebView>(null);
  const [mode, setMode] = useState<'guide' | 'web'>('guide');
  const [progress, setProgress] = useState(0);
  const [navigation, setNavigation] = useState<Pick<WebViewNavigation, 'canGoBack' | 'canGoForward' | 'title' | 'url'> | null>(null);
  const [saved, setSaved] = useState<string[]>([]);

  const onMessage = (event: WebViewMessageEvent) => {
    const message = JSON.parse(event.nativeEvent.data);
    if (message.type === 'save') {
      setSaved((current) => [...current, message.name]);
      feedback.success(`Saved ${message.name}`);
    } else if (message.type === 'unsave') {
      setSaved((current) => current.filter((name) => name !== message.name));
      feedback.info(`Removed ${message.name}`);
    } else if (message.type === 'book') {
      const code = Math.random().toString(36).slice(2, 8).toUpperCase();
      setTimeout(() => {
        ref.current?.postMessage(JSON.stringify({ type: 'booked', code }));
        feedback.success(`Table at ${message.restaurant} booked`);
      }, 800);
    } else if (message.type === 'ask') {
      feedback.info('A local host will reply in Support');
    }
  };

  const progressStyle = useAnimatedStyle(() => ({ width: `${progress * 100}%`, opacity: withTiming(progress < 1 ? 1 : 0, { duration: 400 }) }), [progress]);

  // Greets the traveller by name and tells the page which app version it is in, before the page's own scripts run.
  const before = `window.wayfarer = ${JSON.stringify({ name: session?.name ?? 'traveller', version: '1.4.0' })}; true;`;
  const after = `document.getElementById('hello') && (document.getElementById('hello').textContent = 'Hi ' + window.wayfarer.name + ', here’s your ${guide.city}.'); true;`;

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <Stack.Screen options={{ title: mode === 'guide' ? guide.city : navigation?.title || guide.city }} />
      <View style={[styles.segments, { backgroundColor: theme.card, borderColor: theme.border }]}>
        {(['guide', 'web'] as const).map((item) => (
          <Pressable key={item} testID={`guide-mode-${item}`} onPress={() => setMode(item)} style={[styles.segment, mode === item && { backgroundColor: theme.tint }]}>
            <Text style={{ color: mode === item ? theme.tintText : theme.text, fontWeight: '600' }}>{item === 'guide' ? 'Guide' : 'Web'}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.webWrap}>
        <Animated.View style={[styles.progress, { backgroundColor: theme.tint }, progressStyle]} />
        {mode === 'guide' ? (
          <WebView
            key="guide"
            ref={ref}
            testID="guide-webview"
            source={{ html: guidePage(guide), baseUrl: 'https://guides.wayfarer.example/' }}
            injectedJavaScriptBeforeContentLoaded={before}
            injectedJavaScript={after}
            onMessage={onMessage}
            onLoadProgress={(event) => setProgress(event.nativeEvent.progress)}
            onLoadEnd={() => setProgress(1)}
            onShouldStartLoadWithRequest={(request) => {
              if (request.url.startsWith('https://guides.wayfarer.example/') || request.url.startsWith('about:')) return true;
              if (request.url.startsWith('http')) {
                setMode('web');
                return false;
              }
              return true;
            }}
            style={styles.web}
          />
        ) : (
          <WebView
            key="web"
            ref={ref}
            testID="guide-site"
            source={{ uri: guide.url }}
            onLoadProgress={(event) => setProgress(event.nativeEvent.progress)}
            onLoadEnd={() => setProgress(1)}
            onNavigationStateChange={setNavigation}
            onError={(event) => feedback.error(event.nativeEvent.description)}
            style={styles.web}
          />
        )}
      </View>
      {mode === 'web' ? (
        <View style={[styles.toolbar, { paddingBottom: insets.bottom + 6, backgroundColor: theme.card, borderColor: theme.border }]}>
          <ToolbarButton id="back" icon="chevron.left" disabled={!navigation?.canGoBack} onPress={() => ref.current?.goBack()} />
          <ToolbarButton id="forward" icon="chevron.right" disabled={!navigation?.canGoForward} onPress={() => ref.current?.goForward()} />
          <Text style={[styles.url, { color: theme.muted }]} numberOfLines={1}>
            {navigation?.url.replace(/^https?:\/\//, '') ?? ''}
          </Text>
          <ToolbarButton id="reload" icon="arrow.clockwise" onPress={() => ref.current?.reload()} />
        </View>
      ) : (
        <View style={[styles.toolbar, { paddingBottom: insets.bottom + 6, backgroundColor: theme.card, borderColor: theme.border }]}>
          <SymbolView name="bookmark.fill" size={16} tintColor={theme.tint} />
          <Text testID="guide-saved" style={[styles.url, { color: theme.text }]} numberOfLines={1}>
            {saved.length ? saved.join(', ') : 'Tap Save on a place to keep it with your trip'}
          </Text>
        </View>
      )}
    </View>
  );
}

function ToolbarButton({ id, icon, disabled, onPress }: { id: string; icon: 'chevron.left' | 'chevron.right' | 'arrow.clockwise'; disabled?: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable testID={`guide-${id}`} onPress={onPress} disabled={disabled} accessibilityLabel={id} style={styles.toolbarButton}>
      <SymbolView name={icon} size={20} tintColor={disabled ? theme.border : theme.tint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  segments: { flexDirection: 'row', margin: 12, padding: 3, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  segment: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 9 },
  webWrap: { flex: 1 },
  progress: { position: 'absolute', top: 0, left: 0, height: 3, zIndex: 1 },
  web: { flex: 1, backgroundColor: 'transparent' },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
  toolbarButton: { padding: 8 },
  url: { flex: 1, fontSize: 13, textAlign: 'center' },
});
