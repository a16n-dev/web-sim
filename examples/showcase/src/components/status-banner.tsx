import { useBatteryLevel, useLowPowerMode } from 'expo-battery';
import { useNetworkState } from 'expo-network';
import { SymbolView } from 'expo-symbols';
import { StyleSheet, Text } from 'react-native';
import Animated, { FadeInUp, FadeOutUp, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * A banner over every screen while the phone is offline, as travel apps show before a flight: it slides in when
 * the connection drops and out when it comes back. A low battery without Low Power Mode gets a gentler one.
 */
export function StatusBanner() {
  const insets = useSafeAreaInsets();
  const network = useNetworkState();
  const level = useBatteryLevel();
  const lowPower = useLowPowerMode();
  const offline = network.isConnected === false || network.isInternetReachable === false;
  const lowBattery = !offline && level >= 0 && level <= 0.2 && !lowPower;
  if (!offline && !lowBattery) return null;
  return (
    <Animated.View
      testID={offline ? 'banner-offline' : 'banner-battery'}
      entering={FadeInUp.duration(250)}
      exiting={FadeOutUp.duration(200)}
      layout={LinearTransition}
      pointerEvents="none"
      style={[styles.banner, { top: insets.top + 4, backgroundColor: offline ? '#2B2F33' : '#B5651D' }]}>
      <SymbolView name={offline ? 'wifi.slash' : 'battery.25'} size={16} tintColor="#fff" />
      <Text style={styles.text}>
        {offline ? 'You’re offline. Saved trips and passes still work.' : `Battery at ${Math.round(level * 100)}%. Turn on Low Power Mode for the trip?`}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  text: { color: '#fff', fontSize: 13, fontWeight: '600', flex: 1 },
});
