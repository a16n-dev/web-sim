import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { useTheme } from '@/lib/theme';

const RATES: Record<string, { code: string; rate: number }> = {
  lisbon: { code: 'EUR', rate: 0.92 },
  kyoto: { code: 'JPY', rate: 151.2 },
  reykjavik: { code: 'ISK', rate: 138.4 },
};

/**
 * A currency converter as a form sheet (half the screen, with a grabber): a number pad field with a clear button,
 * inside a sheet, over the trip.
 */
export default function Currency() {
  const theme = useTheme();
  const { trip } = useLocalSearchParams<{ trip?: string }>();
  const { code, rate } = RATES[trip ?? ''] ?? RATES.lisbon;
  const [amount, setAmount] = useState('100');
  const value = Number.parseFloat(amount.replace(',', '.'));
  const converted = Number.isFinite(value) ? new Intl.NumberFormat(undefined, { style: 'currency', currency: code }).format(value * rate) : '–';
  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <Text style={[styles.label, { color: theme.muted }]}>US dollars</Text>
      <TextInput
        testID="currency-amount"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        clearButtonMode="while-editing"
        style={[styles.field, { color: theme.text, backgroundColor: theme.card, borderColor: theme.border }]}
      />
      <Text style={[styles.label, { color: theme.muted }]}>{code}</Text>
      <Text testID="currency-result" style={[styles.result, { color: theme.text }]}>
        {converted}
      </Text>
      <Text style={[styles.note, { color: theme.muted }]}>Example rate: 1 USD = {rate} {code}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 20, gap: 6 },
  label: { fontSize: 13, fontWeight: '600', marginTop: 8 },
  field: { height: 52, borderRadius: 14, borderWidth: 1, paddingHorizontal: 16, fontSize: 22, fontVariant: ['tabular-nums'] },
  result: { fontSize: 34, fontWeight: '700', fontVariant: ['tabular-nums'] },
  note: { fontSize: 12, marginTop: 4 },
});
