import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import type { Trip } from '@/data/trips';
import { fonts } from '@/lib/theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function formatRange(trip: Trip) {
  const start = new Date(`${trip.start}T12:00:00`);
  const end = new Date(start.getTime() + trip.nights * 86400000);
  const format = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
  return `${format.format(start)} – ${format.format(end)}`;
}

/** Days from the phone's today (the clock plugin's) to the trip. */
export function daysUntil(trip: Trip) {
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  return Math.round((new Date(`${trip.start}T12:00:00`).getTime() - today.getTime()) / 86400000);
}

/** A trip as a gradient card that springs down under the finger. */
export function TripCard({ trip, onPress, onLongPress }: { trip: Trip; onPress: () => void; onLongPress: () => void }) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const days = daysUntil(trip);
  return (
    <AnimatedPressable
      testID={`trip-${trip.id}`}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => (scale.value = withSpring(0.97, { damping: 15, stiffness: 300 }))}
      onPressOut={() => (scale.value = withSpring(1, { damping: 15, stiffness: 300 }))}
      style={[styles.card, animated]}>
      <LinearGradient colors={trip.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.gradient}>
        <View style={styles.top}>
          <View style={styles.pill}>
            <Text style={styles.pillText}>{days > 0 ? `in ${days} days` : days === 0 ? 'today' : 'past'}</Text>
          </View>
          <SymbolView name="airplane" size={20} tintColor="rgba(255,255,255,0.9)" />
        </View>
        <Text style={styles.city}>{trip.city}</Text>
        <Text style={styles.meta}>
          {trip.country} · {formatRange(trip)} · {trip.nights} nights
        </Text>
      </LinearGradient>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, overflow: 'hidden', marginBottom: 14, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
  gradient: { padding: 20, minHeight: 170, justifyContent: 'flex-end' },
  top: { position: 'absolute', top: 16, left: 20, right: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pill: { backgroundColor: 'rgba(0,0,0,0.22)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  pillText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  city: { color: '#fff', fontFamily: fonts.display, fontSize: 36, letterSpacing: -0.5 },
  meta: { color: 'rgba(255,255,255,0.92)', fontSize: 14, marginTop: 4, fontWeight: '500' },
});
