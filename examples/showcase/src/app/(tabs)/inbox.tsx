import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, Title } from '@/components/ui';
import { trips } from '@/data/trips';
import { useFeedback } from '@/lib/feedback';
import { ensureNotificationPermission, scheduleTripReminder, useInbox, type InboxItem } from '@/lib/inbox';
import { useTheme } from '@/lib/theme';

/**
 * Notifications: the permission prompt, a scheduled gate alert that arrives as a banner (or from the notifications
 * panel's push composer), the tab's badge and the app icon's badge, and rows that swipe away.
 */
export default function Inbox() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const feedback = useFeedback();
  const { items, unread, markAllRead, clear } = useInbox();
  const [permission, setPermission] = useState<Notifications.NotificationPermissionsStatus | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);

  useEffect(() => {
    Notifications.getPermissionsAsync().then(setPermission);
  }, []);

  const enable = async () => {
    const granted = await ensureNotificationPermission();
    setPermission(await Notifications.getPermissionsAsync());
    if (granted) feedback.success('Notifications on');
  };

  const simulate = async () => {
    if (!(await ensureNotificationPermission())) return enable();
    const trip = trips[Math.floor(Math.random() * trips.length)];
    await scheduleTripReminder(trip, 3);
    feedback.info('A gate alert arrives in 3 seconds');
  };

  const visible = items.filter((item) => !hidden.includes(item.id));
  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={{ paddingTop: insets.top + 12, paddingLeft: insets.left + 16, paddingRight: insets.right + 16, paddingBottom: insets.bottom + 100 }}>
      <View style={styles.header}>
        <Title>Inbox</Title>
        {unread > 0 && (
          <Pressable testID="inbox-read-all" onPress={markAllRead}>
            <Text style={{ color: theme.tint, fontWeight: '600' }}>Mark all read</Text>
          </Pressable>
        )}
      </View>

      {permission && !permission.granted && (
        <Card style={styles.prompt}>
          <SymbolView name="bell.badge" size={28} tintColor={theme.accent} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.text, fontWeight: '700', fontSize: 16 }}>Get gate changes as they happen</Text>
            <Text style={{ color: theme.muted, marginTop: 2 }}>{permission.canAskAgain ? 'We only notify you about your trips.' : 'Notifications are off for Wayfarer in Settings.'}</Text>
          </View>
          <Button testID="inbox-enable" label="Turn on" onPress={enable} style={{ minHeight: 38 }} />
        </Card>
      )}

      <View style={styles.buttons}>
        <Button testID="inbox-simulate" label="Simulate a gate alert" icon="airplane.departure" onPress={simulate} kind="secondary" style={{ flex: 1 }} />
        {items.length > 0 && <Button testID="inbox-clear" label="Clear" kind="danger" onPress={clear} />}
      </View>

      {visible.length === 0 ? (
        <Text testID="inbox-empty" style={[styles.empty, { color: theme.muted }]}>
          Nothing yet. Simulate an alert, or push one from the simulator’s notifications panel.
        </Text>
      ) : (
        <Card>
          {visible.map((item, index) => (
            <Animated.View key={item.id} entering={FadeIn} exiting={FadeOut} layout={LinearTransition}>
              <ReanimatedSwipeable
                friction={2}
                rightThreshold={60}
                renderRightActions={() => (
                  <Pressable testID={`inbox-delete-${index}`} onPress={() => setHidden((current) => [...current, item.id])} style={[styles.delete, { backgroundColor: theme.danger }]}>
                    <SymbolView name="trash" size={20} tintColor="#fff" />
                  </Pressable>
                )}>
                <Message item={item} last={index === visible.length - 1} />
              </ReanimatedSwipeable>
            </Animated.View>
          ))}
        </Card>
      )}
    </ScrollView>
  );
}

function Message({ item, last }: { item: InboxItem; last: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      testID={`inbox-item-${item.id}`}
      onPress={() => item.tripId && router.push({ pathname: '/trip/[id]', params: { id: item.tripId } })}
      style={[styles.message, { backgroundColor: theme.card }, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }]}>
      <View style={[styles.dot, { backgroundColor: item.read ? 'transparent' : theme.accent }]} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.text, fontWeight: item.read ? '500' : '700', fontSize: 15 }}>{item.title}</Text>
        <Text style={{ color: theme.muted, marginTop: 2 }}>{item.body}</Text>
      </View>
      <Text style={{ color: theme.muted, fontSize: 12 }}>{new Date(item.date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  prompt: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, marginTop: 16 },
  buttons: { flexDirection: 'row', gap: 10, marginVertical: 16 },
  empty: { textAlign: 'center', marginTop: 32, paddingHorizontal: 24, lineHeight: 21 },
  message: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 14 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
  delete: { width: 80, alignItems: 'center', justifyContent: 'center' },
});
