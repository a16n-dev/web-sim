import { GlassContainer, GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { SymbolView } from 'expo-symbols';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

import { Lab } from './Lab';

export default function GlassLab() {
  const theme = useTheme();
  return (
    <Lab id="glass" title={`expo-glass-effect · ${isLiquidGlassAvailable() ? 'liquid glass' : 'no liquid glass'}`}>
      {() => (
        <View testID="glass-stage" style={styles.stage}>
          <View style={[styles.blob, { backgroundColor: '#FF6B3D', left: -20, top: 10 }]} />
          <View style={[styles.blob, { backgroundColor: '#3D8BFF', right: -10, top: 60, width: 150, height: 150 }]} />
          <View style={[styles.blob, { backgroundColor: '#FFD23D', left: 120, top: 120, width: 90, height: 90 }]} />
          <Text style={[styles.backdrop, { color: theme.text }]}>Liquid Glass</Text>
          <GlassContainer spacing={10} style={styles.container}>
            <GlassView style={styles.pill}>
              <SymbolView name="play.fill" size={20} tintColor={theme.text} />
              <Text style={[styles.label, { color: theme.text }]}>Regular</Text>
            </GlassView>
            <GlassView glassEffectStyle="clear" style={styles.pill}>
              <Text style={[styles.label, { color: theme.text }]}>Clear</Text>
            </GlassView>
            <GlassView tintColor="#30A46C" isInteractive style={styles.pill}>
              <Text style={[styles.label, { color: '#fff' }]}>Tinted</Text>
            </GlassView>
            <GlassView style={styles.circle} isInteractive>
              <SymbolView name="heart.fill" size={22} tintColor="#E5484D" />
            </GlassView>
          </GlassContainer>
        </View>
      )}
    </Lab>
  );
}

const styles = StyleSheet.create({
  stage: { height: 200, width: '100%', borderRadius: 14, overflow: 'hidden', justifyContent: 'flex-end', padding: 12 },
  blob: { position: 'absolute', width: 120, height: 120, borderRadius: 999 },
  backdrop: { position: 'absolute', top: 24, left: 16, fontSize: 34, fontWeight: '800' },
  container: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, height: 44, borderRadius: 22 },
  circle: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 15, fontWeight: '600' },
});
