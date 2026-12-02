import { Stack } from 'expo-router';

/**
 * Screens for the iOS status bar: with no style set it follows the content under it, as `UIStatusBarStyleDefault`
 * does since iOS 17; a screen's `statusBarStyle` holds it whatever is under it.
 */
export default function StatusBarLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="light" options={{ statusBarStyle: 'light' }} />
    </Stack>
  );
}
