import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

import { Lab } from './Lab';

const SF_NAMES: SymbolViewProps['name'][] = [
  'house.fill', 'gear', 'heart.fill', 'magnifyingglass', 'plus.circle', 'star.fill', 'bell', 'trash',
  'person.crop.circle', 'paperplane.fill', 'square.and.arrow.up', 'calendar', 'cart', 'lock.fill', 'camera',
  'chevron.right',
];

const WEIGHTS = ['ultraLight', 'light', 'regular', 'semibold', 'black'] as const;

export default function SymbolsLab() {
  const theme = useTheme();
  return (
    <Lab id="symbols" title="expo-symbols">
      {() => (
        <View style={styles.column}>
          <View testID="symbols-grid" style={styles.row}>
            {SF_NAMES.map((name) => (
              <SymbolView key={String(name)} name={name} size={28} tintColor={theme.text} />
            ))}
          </View>
          <View style={styles.row}>
            {WEIGHTS.map((weight) => (
              <SymbolView key={weight} name="heart" weight={weight} size={32} tintColor="#E5484D" />
            ))}
          </View>
          <View style={styles.row}>
            <SymbolView name="cloud.sun.fill" size={40} />
            <SymbolView name="folder.fill" type="hierarchical" size={40} tintColor="#30A46C" />
            <SymbolView name="bell.badge" type="palette" colors={['#E5484D', '#FFC53D']} size={40} />
            <SymbolView name={{ ios: 'leaf', android: 'eco', web: 'eco' }} size={40} tintColor="#30A46C" />
            <SymbolView name="bolt.fill" size={40} tintColor="#FFB224" animationSpec={{ effect: { type: 'pulse' }, repeating: true }} />
            <SymbolView
              name={'not.a.real.symbol' as SymbolViewProps['name']}
              size={40}
              fallback={<Text testID="symbols-fallback" style={{ color: theme.textSecondary, fontSize: 12 }}>fallback</Text>}
            />
          </View>
        </View>
      )}
    </Lab>
  );
}

const styles = StyleSheet.create({
  column: { gap: 12, width: '100%' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' },
});
