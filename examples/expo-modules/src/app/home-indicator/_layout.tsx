import { Stack } from 'expo-router';

/** A stack whose screens ask iOS for the home indicator, as `autoHideHomeIndicator` does on a device. */
export default function HomeIndicatorLayout() {
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: 'Home indicator' }} />
      <Stack.Screen name="immersive" options={{ headerShown: false, autoHideHomeIndicator: true }} />
    </Stack>
  );
}
