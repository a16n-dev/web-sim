import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { fonts, useTheme } from '@/lib/theme';

export function Title({ children, style }: { children: ReactNode; style?: object }) {
  const theme = useTheme();
  return <Text style={[styles.title, { color: theme.text }, style]}>{children}</Text>;
}

export function SectionHeader({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <Text style={[styles.sectionHeader, { color: theme.muted }]}>{children}</Text>;
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }, style]}>{children}</View>;
}

type ButtonProps = {
  label: string;
  onPress: () => void;
  icon?: SymbolViewProps['name'];
  kind?: 'primary' | 'secondary' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  testID?: string;
  /** The label's colour, for a button on a coloured background. */
  color?: string;
  style?: StyleProp<ViewStyle>;
};

export function Button({ label, onPress, icon, kind = 'primary', loading, disabled, testID, color: labelColor, style }: ButtonProps) {
  const theme = useTheme();
  const background = kind === 'primary' ? theme.tint : kind === 'danger' ? 'transparent' : theme.card;
  const color = labelColor ?? (kind === 'primary' ? theme.tintText : kind === 'danger' ? theme.danger : theme.text);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background, borderColor: kind === 'primary' ? background : theme.border, opacity: disabled ? 0.5 : pressed ? 0.75 : 1 },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <>
          {icon && <SymbolView name={icon} size={18} tintColor={color} />}
          <Text style={[styles.buttonLabel, { color }]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

type RowProps = {
  icon: SymbolViewProps['name'];
  label: string;
  value?: string;
  onPress?: () => void;
  toggle?: { value: boolean; onChange: (value: boolean) => void };
  tint?: string;
  testID?: string;
  last?: boolean;
};

/** A settings-style row: an icon, a label, and a value, a switch or a chevron. */
export function Row({ icon, label, value, onPress, toggle, tint, testID, last }: RowProps) {
  const theme = useTheme();
  const content = (
    <View style={[styles.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }]}>
      <View style={[styles.rowIcon, { backgroundColor: tint ?? theme.tint }]}>
        <SymbolView name={icon} size={16} tintColor="#fff" />
      </View>
      <Text style={[styles.rowLabel, { color: theme.text }]} numberOfLines={1}>
        {label}
      </Text>
      {value !== undefined && (
        <Text testID={testID && `${testID}-value`} style={[styles.rowValue, { color: theme.muted }]} numberOfLines={1}>
          {value}
        </Text>
      )}
      {toggle && <Switch testID={testID} value={toggle.value} onValueChange={toggle.onChange} trackColor={{ true: theme.tint, false: theme.border }} />}
      {onPress && !toggle && <SymbolView name="chevron.right" size={14} tintColor={theme.muted} />}
    </View>
  );
  return onPress ? (
    <Pressable testID={testID} onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      {content}
    </Pressable>
  ) : (
    content
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.display, fontSize: 34, letterSpacing: -0.5 },
  sectionHeader: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 24, marginBottom: 8, marginHorizontal: 4 },
  card: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, paddingHorizontal: 18, borderRadius: 14, borderWidth: 1 },
  buttonLabel: { fontSize: 16, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, minHeight: 50 },
  rowIcon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { flex: 1, fontSize: 16 },
  rowValue: { fontSize: 15, maxWidth: '55%' },
});
