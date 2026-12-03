import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useRef, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui';
import { tripById } from '@/data/trips';
import { useTheme } from '@/lib/theme';

/**
 * Scans a paper boarding pass's barcode. The camera plugin's feed stands in for the camera; its panel (or
 * `web-sim run camera scan '{"data":"M1TRAVELLER/ALEX K7Q2ZP LHRLISWF 0214"}'`) puts a barcode in view.
 */
export default function Scan() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { trip: tripId } = useLocalSearchParams<{ trip?: string }>();
  const trip = tripId ? tripById(tripId) : undefined;
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const handled = useRef(false);

  const scanned = (result: BarcodeScanningResult) => {
    if (handled.current) return;
    handled.current = true;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const matches = trip && result.data.includes(trip.confirmation);
    Alert.alert(matches ? 'Pass added' : 'Pass scanned', matches ? `Your ${trip.city} pass is saved for offline use.` : `${result.type.toUpperCase()}: ${result.data}`, [
      { text: 'Scan another', style: 'cancel', onPress: () => (handled.current = false) },
      { text: 'Done', onPress: () => router.back() },
    ]);
  };

  if (!permission) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  if (!permission.granted) {
    return (
      <View style={[styles.ask, { backgroundColor: theme.background, paddingBottom: insets.bottom + 24 }]}>
        <SymbolView name="camera" size={44} tintColor={theme.tint} />
        <Text style={[styles.askTitle, { color: theme.text }]}>Scan your boarding pass</Text>
        <Text style={{ color: theme.muted, textAlign: 'center', marginBottom: 16 }}>Wayfarer needs the camera to read the barcode on a paper pass.</Text>
        {permission.canAskAgain ? (
          <Button testID="scan-allow" label="Allow camera" onPress={requestPermission} style={{ alignSelf: 'stretch' }} />
        ) : (
          <Button testID="scan-settings" label="Open Settings" onPress={() => Linking.openSettings()} style={{ alignSelf: 'stretch' }} />
        )}
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <CameraView
        testID="scan-camera"
        style={StyleSheet.absoluteFill}
        facing="back"
        enableTorch={torch}
        barcodeScannerSettings={{ barcodeTypes: ['pdf417', 'aztec', 'qr'] }}
        onBarcodeScanned={scanned}
      />
      <View style={styles.frame} pointerEvents="none" />
      <Text style={styles.caption}>Line up the barcode on your pass</Text>
      <Pressable testID="scan-torch" onPress={() => setTorch((value) => !value)} style={[styles.torch, { bottom: insets.bottom + 32 }]} accessibilityLabel="Torch">
        <SymbolView name={torch ? 'flashlight.on.fill' : 'flashlight.off.fill'} size={24} tintColor={torch ? '#FFD60A' : '#fff'} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  frame: { width: '78%', aspectRatio: 1.6, borderWidth: 3, borderColor: 'rgba(255,255,255,0.9)', borderRadius: 20 },
  caption: { color: '#fff', fontSize: 15, fontWeight: '600', marginTop: 20, textShadowColor: '#000', textShadowRadius: 6 },
  torch: { position: 'absolute', width: 60, height: 60, borderRadius: 30, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  ask: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 32 },
  askTitle: { fontSize: 22, fontWeight: '700' },
});
