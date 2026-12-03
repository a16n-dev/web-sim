import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, Alert, Platform, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TripCard } from '@/components/trip-card';
import { Title } from '@/components/ui';
import { trips as allTrips, type Trip } from '@/data/trips';
import { useFeedback } from '@/lib/feedback';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

/**
 * Upcoming trips. Pull to refresh makes a real request (through the network plugin: offline fails it, latency
 * holds the spinner); a long press opens the platform's action sheet.
 */
export default function Trips() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const feedback = useFeedback();
  const [trips, setTrips] = useState<Trip[]>(allTrips);
  const [refreshing, setRefreshing] = useState(false);
  const [syncedAt, setSyncedAt] = useState<Date | null>(null);

  const refresh = async () => {
    setRefreshing(true);
    try {
      const response = await fetch('https://httpbin.org/uuid');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await response.json();
      setSyncedAt(new Date());
      setTrips(allTrips);
      feedback.success('Trips up to date');
    } catch {
      feedback.error('Couldn’t sync. Showing saved trips.');
    } finally {
      setRefreshing(false);
    }
  };

  const remove = (trip: Trip) => {
    Alert.alert(`Delete ${trip.city}?`, 'Your bookings stay with the airline and hotel.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setTrips((current) => current.filter((item) => item.id !== trip.id));
          feedback.impact(Haptics.ImpactFeedbackStyle.Heavy);
          feedback.info(`${trip.city} removed`);
        },
      },
    ]);
  };

  const actions = (trip: Trip) => {
    feedback.impact(Haptics.ImpactFeedbackStyle.Light);
    const options = ['Open', 'Support chat', 'Delete trip', 'Cancel'];
    const handle = (index: number) => {
      if (index === 0) router.push({ pathname: '/trip/[id]', params: { id: trip.id } });
      if (index === 1) router.push('/support');
      if (index === 2) remove(trip);
    };
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions({ title: trip.city, options, cancelButtonIndex: 3, destructiveButtonIndex: 2 }, handle);
    } else {
      Alert.alert(trip.city, undefined, [
        { text: 'Open', onPress: () => handle(0) },
        { text: 'Delete', onPress: () => handle(2) },
        { text: 'Cancel', style: 'cancel' },
      ]);
    }
  };

  return (
    <ScrollView
      testID="trips-scroll"
      style={{ backgroundColor: theme.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingLeft: insets.left + 16, paddingRight: insets.right + 16, paddingBottom: insets.bottom + 100 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.tint} colors={[theme.tint]} />}>
      <Text style={[styles.greeting, { color: theme.muted }]}>
        {greeting()}, {session?.name.split(' ')[0]}
      </Text>
      <Title style={styles.title}>Your trips</Title>
      {trips.map((trip, index) => (
        <Animated.View key={trip.id} entering={FadeInDown.delay(index * 90).springify()} layout={LinearTransition.springify()}>
          <TripCard trip={trip} onPress={() => router.push({ pathname: '/trip/[id]', params: { id: trip.id } })} onLongPress={() => actions(trip)} />
        </Animated.View>
      ))}
      {trips.length === 0 && <Text style={[styles.empty, { color: theme.muted }]}>No trips. Pull down to sync them back.</Text>}
      <View style={styles.footer}>
        <Text testID="trips-synced" style={{ color: theme.muted, fontSize: 12 }}>
          {syncedAt ? `Synced ${syncedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'Pull down to sync · long press a trip for actions'}
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  greeting: { fontSize: 15, fontWeight: '500', marginLeft: 2 },
  title: { marginBottom: 16 },
  empty: { textAlign: 'center', marginTop: 40 },
  footer: { alignItems: 'center', marginTop: 8 },
});
