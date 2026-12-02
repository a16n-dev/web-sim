import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

/**
 * One module's test bench: buttons that call the module, and the last result. Every button has a testID, so
 * `web-sim` can press it by `#<lab>-<label>`.
 */
export function Lab({ id, title, children }: { id: string; title: string; children: (log: (value: unknown) => void) => ReactNode }) {
  const theme = useTheme();
  const [result, setResult] = useState<string>('');
  const log = (value: unknown) => setResult(typeof value === 'string' ? value : JSON.stringify(value, null, 1));
  return (
    <View testID={`lab-${id}`} style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
      <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
      <View style={styles.buttons}>{children(log)}</View>
      {result !== '' && (
        <Text testID={`${id}-result`} style={[styles.result, { color: theme.textSecondary }]} numberOfLines={12}>
          {result}
        </Text>
      )}
    </View>
  );
}

export function LabButton({ id, label, onPress }: { id: string; label: string; onPress: () => void | Promise<void> }) {
  const theme = useTheme();
  return (
    <Pressable
      testID={`${id}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: theme.backgroundSelected, opacity: pressed ? 0.6 : 1 }]}>
      <Text style={[styles.buttonText, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, padding: 14, gap: 10 },
  title: { fontSize: 15, fontWeight: '600' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  buttonText: { fontSize: 13, fontWeight: '500' },
  result: { fontSize: 12, fontFamily: 'monospace' },
});
