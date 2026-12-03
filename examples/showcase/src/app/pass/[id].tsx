import * as Brightness from 'expo-brightness';
import { useKeepAwake } from 'expo-keep-awake';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tripById } from '@/data/trips';
import { fonts } from '@/lib/theme';

/**
 * The boarding pass, as airline apps show it at the gate: the screen at full brightness and kept awake while it's
 * open, and the brightness put back when it closes.
 */
export default function Pass() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const trip = tripById(id);
  const insets = useSafeAreaInsets();
  useKeepAwake('boarding-pass');

  useEffect(() => {
    let previous: number | null = null;
    (async () => {
      const { granted } = await Brightness.requestPermissionsAsync();
      if (!granted) return;
      previous = await Brightness.getBrightnessAsync();
      await Brightness.setBrightnessAsync(1);
    })();
    return () => {
      if (previous !== null) Brightness.setBrightnessAsync(previous);
    };
  }, []);

  if (!trip) return null;
  const bars = barcode(`${trip.confirmation}${trip.flight.code}${trip.flight.seat}`);
  return (
    <LinearGradient colors={trip.colors} style={[styles.screen, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
      <Pressable testID="pass-close" onPress={() => router.back()} style={styles.close} accessibilityLabel="Close">
        <SymbolView name="xmark" size={18} tintColor="#fff" />
      </Pressable>
      <View style={styles.ticket}>
        <Text style={styles.airline}>WAYFARER AIR · {trip.flight.code}</Text>
        <View style={styles.route}>
          <Text style={styles.code}>{trip.flight.from}</Text>
          <SymbolView name="airplane" size={26} tintColor="#14181B" />
          <Text style={styles.code}>{trip.flight.to}</Text>
        </View>
        <View style={styles.details}>
          {[
            ['Gate', trip.flight.gate],
            ['Seat', trip.flight.seat],
            ['Boards', trip.flight.departs],
            ['Ref', trip.confirmation],
          ].map(([label, value]) => (
            <View key={label}>
              <Text style={styles.label}>{label}</Text>
              <Text style={styles.value}>{value}</Text>
            </View>
          ))}
        </View>
        <View testID="pass-barcode" style={styles.barcode}>
          {bars.map((width, index) => (
            <View key={index} style={{ width, backgroundColor: index % 2 === 0 ? '#14181B' : 'transparent' }} />
          ))}
        </View>
        <Text style={styles.hint}>Screen brightness is turned up while your pass is open.</Text>
      </View>
    </LinearGradient>
  );
}

/** Bar widths from a string, so each pass draws its own (made-up) barcode. */
function barcode(text: string) {
  const widths: number[] = [];
  for (const char of text.repeat(3)) {
    const code = char.charCodeAt(0);
    widths.push(1 + (code % 3), 1 + ((code >> 2) % 2), 1 + ((code >> 3) % 4), 1 + ((code >> 1) % 2));
  }
  return widths;
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20, justifyContent: 'center' },
  close: { position: 'absolute', top: 60, right: 20, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.3)', alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  ticket: { backgroundColor: '#fff', borderRadius: 24, padding: 24, maxWidth: 440, alignSelf: 'center', width: '100%' },
  airline: { fontSize: 12, fontWeight: '700', letterSpacing: 1.2, color: '#5E6A71' },
  route: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 18 },
  code: { fontFamily: fonts.display, fontSize: 44, color: '#14181B' },
  details: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 24 },
  label: { fontSize: 11, fontWeight: '700', color: '#5E6A71', letterSpacing: 0.8 },
  value: { fontSize: 18, fontWeight: '700', color: '#14181B', marginTop: 2 },
  barcode: { flexDirection: 'row', height: 84, justifyContent: 'center', overflow: 'hidden' },
  hint: { textAlign: 'center', color: '#5E6A71', fontSize: 12, marginTop: 14 },
});
