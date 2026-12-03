import * as Calendar from 'expo-calendar';
import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { interpolate, useAnimatedRef, useAnimatedStyle, useScrollOffset } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { daysUntil, formatRange } from '@/components/trip-card';
import { Button, Card, Row, SectionHeader } from '@/components/ui';
import { tripById } from '@/data/trips';
import { useFeedback } from '@/lib/feedback';
import { ensureNotificationPermission, scheduleTripReminder } from '@/lib/inbox';
import { useSession } from '@/lib/session';
import { fonts, useTheme } from '@/lib/theme';

const HERO = 300;

/**
 * A trip: a parallax hero under a transparent header (with the light status bar the screen asks for), the boarding
 * pass, and actions that reach the calendar, notifications, clipboard, photos, files and the share sheet.
 */
export default function TripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const trip = tripById(id);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const feedback = useFeedback();
  const { settings } = useSession();
  const [cover, setCover] = useState<string | null>(null);
  const [reminding, setReminding] = useState(false);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const offset = useScrollOffset(scrollRef);

  const heroStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(offset.value, [-HERO, 0, HERO], [-HERO / 2, 0, HERO * 0.6]) },
      { scale: interpolate(offset.value, [-HERO, 0, HERO], [2, 1, 1]) },
    ],
  }));
  const titleStyle = useAnimatedStyle(() => ({ opacity: interpolate(offset.value, [0, HERO * 0.6], [1, 0], 'clamp') }));

  if (!trip) {
    return (
      <View style={[styles.missing, { backgroundColor: theme.background }]}>
        <Text style={{ color: theme.text }}>That trip doesn’t exist.</Text>
      </View>
    );
  }

  const remind = async () => {
    if (!settings.tripReminders) {
      Alert.alert('Trip reminders are off', 'Turn them on in Profile to get boarding alerts.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open Profile', onPress: () => router.navigate('/profile') },
      ]);
      return;
    }
    setReminding(true);
    try {
      if (!(await ensureNotificationPermission())) {
        Alert.alert('Notifications are off', 'Allow notifications for Wayfarer in Settings to get boarding alerts.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Settings', onPress: () => Linking.openSettings() },
        ]);
        return;
      }
      await scheduleTripReminder(trip, 10);
      feedback.success('We’ll remind you in 10 seconds');
    } finally {
      setReminding(false);
    }
  };

  const addToCalendar = async () => {
    const { granted } = await Calendar.requestCalendarPermissionsAsync();
    if (!granted) return feedback.error('Calendar access was denied');
    const calendar = await Calendar.getDefaultCalendarAsync().catch(async () => (await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT)).find((item) => item.allowsModifications));
    if (!calendar) return feedback.error('No calendar to add to');
    const start = new Date(`${trip.start}T00:00:00`);
    await Calendar.createEventAsync(calendar.id, {
      title: `${trip.city} trip`,
      startDate: start,
      endDate: new Date(start.getTime() + trip.nights * 86400000),
      allDay: true,
      location: trip.hotel,
      notes: `Flight ${trip.flight.code} · confirmation ${trip.confirmation}`,
    });
    feedback.success(`Added to ${calendar.title}`);
  };

  const share = async () => {
    const file = new File(Paths.cache, `${trip.id}-itinerary.txt`);
    const text = [`${trip.city}, ${trip.country}`, formatRange(trip), `Flight ${trip.flight.code} ${trip.flight.from}→${trip.flight.to}`, `Stay: ${trip.hotel}`, '', ...trip.itinerary.map((item) => `${item.time}  ${item.title}`)].join('\n');
    file.write(text);
    await Sharing.shareAsync(file.uri, { mimeType: 'text/plain', dialogTitle: `${trip.city} itinerary` });
  };

  const copyCode = async () => {
    await Clipboard.setStringAsync(trip.confirmation);
    feedback.success(`Copied ${trip.confirmation}`);
  };

  const pickCover = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [16, 10], quality: 0.8 });
    if (!result.canceled) {
      setCover(result.assets[0].uri);
      feedback.success('Cover updated');
    }
  };

  const days = daysUntil(trip);
  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <Animated.ScrollView ref={scrollRef} testID="trip-scroll" scrollEventThrottle={16} contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
        <Animated.View style={[styles.hero, heroStyle]}>
          {cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" transition={300} /> : <LinearGradient colors={trip.colors} style={StyleSheet.absoluteFill} />}
          <LinearGradient colors={['rgba(0,0,0,0.35)', 'transparent', 'rgba(0,0,0,0.45)']} style={StyleSheet.absoluteFill} />
          <Animated.View style={[styles.heroText, { paddingTop: insets.top + 56, paddingLeft: insets.left + 20, paddingRight: insets.right + 20 }, titleStyle]}>
            <Text style={styles.country}>{trip.country.toUpperCase()}</Text>
            <Text testID="trip-title" style={styles.city}>
              {trip.city}
            </Text>
            <Text style={styles.dates}>
              {formatRange(trip)} · {days > 0 ? `${days} days to go` : 'now'}
            </Text>
          </Animated.View>
          <Pressable testID="trip-cover" onPress={pickCover} style={[styles.coverButton, { right: insets.right + 16 }]} accessibilityLabel="Change cover photo">
            <SymbolView name="photo" size={18} tintColor="#fff" />
          </Pressable>
        </Animated.View>

        <View style={[styles.body, { backgroundColor: theme.background, paddingLeft: insets.left + 16, paddingRight: insets.right + 16 }]}>
          <Pressable testID="trip-pass" onPress={() => router.push({ pathname: '/pass/[id]', params: { id: trip.id } })}>
            <Card style={styles.pass}>
              <View style={styles.passRow}>
                <View>
                  <Text style={[styles.airport, { color: theme.text }]}>{trip.flight.from}</Text>
                  <Text style={{ color: theme.muted }}>{trip.flight.departs}</Text>
                </View>
                <SymbolView name="airplane" size={22} tintColor={theme.tint} />
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.airport, { color: theme.text }]}>{trip.flight.to}</Text>
                  <Text style={{ color: theme.muted }}>{trip.flight.code}</Text>
                </View>
              </View>
              <View style={[styles.passDivider, { borderColor: theme.border }]} />
              <View style={styles.passRow}>
                <Detail label="Gate" value={trip.flight.gate} />
                <Detail label="Seat" value={trip.flight.seat} />
                <Detail label="Boards" value={trip.flight.departs} />
                <SymbolView name="qrcode" size={30} tintColor={theme.text} />
              </View>
            </Card>
          </Pressable>

          <View style={styles.actions}>
            <Button testID="trip-remind" label="Boarding alert" icon="bell" onPress={remind} loading={reminding} style={{ flex: 1 }} />
            <Button testID="trip-share" label="Share" icon="square.and.arrow.up" kind="secondary" onPress={share} style={{ flex: 1 }} />
          </View>

          <SectionHeader>Booking</SectionHeader>
          <Card>
            <Row testID="trip-copy" icon="doc.on.doc" label="Confirmation" value={trip.confirmation} onPress={copyCode} />
            <Row icon="bed.double" label="Stay" value={trip.hotel} tint={theme.accent} />
            <Row testID="trip-currency" icon="dollarsign.circle" label="Currency" onPress={() => router.push({ pathname: '/currency', params: { trip: trip.id } })} tint="#B5651D" />
            <Row testID="trip-calendar" icon="calendar" label="Add to calendar" onPress={addToCalendar} tint="#D64545" />
            <Row testID="trip-scan" icon="barcode.viewfinder" label="Scan a paper pass" onPress={() => router.push({ pathname: '/scan', params: { trip: trip.id } })} tint="#5B5BD6" />
            <Row testID="trip-guide" icon="book" label={`${trip.city} guide`} onPress={() => router.push({ pathname: '/guide/[slug]', params: { slug: trip.guide } })} tint="#2E8B57" last />
          </Card>

          <SectionHeader>Itinerary</SectionHeader>
          <Card style={{ padding: 16 }}>
            {trip.itinerary.map((item, index) => (
              <View key={index} style={styles.step}>
                <Text style={[styles.time, { color: theme.tint }]}>{item.time}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontSize: 16, fontWeight: '500' }}>{item.title}</Text>
                  {item.note && <Text style={{ color: theme.muted, marginTop: 2 }}>{item.note}</Text>}
                </View>
              </View>
            ))}
          </Card>
        </View>
      </Animated.ScrollView>
    </View>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View>
      <Text style={{ color: theme.muted, fontSize: 12, fontWeight: '600' }}>{label.toUpperCase()}</Text>
      <Text style={{ color: theme.text, fontSize: 18, fontWeight: '700', marginTop: 2 }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  hero: { height: HERO, overflow: 'hidden' },
  heroText: { flex: 1, justifyContent: 'flex-end', padding: 20, paddingBottom: 40 },
  country: { color: 'rgba(255,255,255,0.85)', fontSize: 13, fontWeight: '700', letterSpacing: 1.5 },
  city: { color: '#fff', fontFamily: fonts.display, fontSize: 48, letterSpacing: -1 },
  dates: { color: 'rgba(255,255,255,0.92)', fontSize: 15, fontWeight: '500' },
  coverButton: { position: 'absolute', right: 16, bottom: 36, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' },
  body: { marginTop: -24, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 20 },
  pass: { padding: 18 },
  passRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  passDivider: { borderTopWidth: 1, borderStyle: 'dashed', marginVertical: 14 },
  airport: { fontFamily: fonts.display, fontSize: 30 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  step: { flexDirection: 'row', gap: 14, paddingVertical: 8 },
  time: { width: 48, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
