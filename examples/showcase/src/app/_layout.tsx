import { Toasts } from '@backpackapp-io/react-native-toast';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import { LockScreen } from '@/components/lock-screen';
import { StatusBanner } from '@/components/status-banner';
import { InboxProvider } from '@/lib/inbox';
import { SessionProvider, useSession } from '@/lib/session';
import { fonts, useTheme } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <SessionProvider>
          <InboxProvider>
            <App />
          </InboxProvider>
        </SessionProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

function App() {
  const theme = useTheme();
  const { ready, session, locked } = useSession();

  // Hold the splash screen until the keychain has said whether someone is signed in.
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;

  const navigationTheme = theme.dark ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider value={{ ...navigationTheme, colors: { ...navigationTheme.colors, primary: theme.tint, background: theme.background, card: theme.card } }}>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerTitleStyle: { fontFamily: fonts.heading }, headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Protected guard={session !== null}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="trip/[id]" options={{ headerTransparent: true, headerTitle: '', headerTintColor: '#fff', statusBarStyle: 'light' }} />
          <Stack.Screen name="guide/[slug]" options={{ title: 'Guide' }} />
          <Stack.Screen name="pass/[id]" options={{ presentation: 'fullScreenModal', headerShown: false, statusBarStyle: 'light' }} />
          <Stack.Screen name="scan" options={{ presentation: 'modal', title: 'Scan boarding pass' }} />
          <Stack.Screen name="currency" options={{ presentation: 'formSheet', title: 'Currency', sheetAllowedDetents: [0.5, 1], sheetGrabberVisible: true }} />
          <Stack.Screen name="support" options={{ title: 'Support' }} />
        </Stack.Protected>
        <Stack.Protected guard={session === null}>
          <Stack.Screen name="sign-in" options={{ headerShown: false, animation: 'fade' }} />
        </Stack.Protected>
      </Stack>
      <StatusBanner />
      {locked && <LockScreen />}
      {/* The library paints the pressable under each toast in its own gray, with tighter corners: match it to the card. */}
      <Toasts defaultStyle={{ pressable: { backgroundColor: theme.card, borderRadius: 16 }, view: { borderRadius: 16 }, text: { color: theme.text } }} />
    </ThemeProvider>
  );
}
