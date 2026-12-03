import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

export type InboxItem = { id: string; title: string; body: string; date: number; read: boolean; tripId?: string };

// Show banners while the app is open, as a travel app would for a gate change.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: true }),
});

type Value = {
  items: InboxItem[];
  unread: number;
  markAllRead(): void;
  clear(): void;
};

const InboxContext = createContext<Value | null>(null);

/** Every notification the app receives, kept as an inbox, and a tap on one opens its trip. */
export function InboxProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<InboxItem[]>([]);

  useEffect(() => {
    if (Platform.OS === 'android') {
      Notifications.setNotificationChannelAsync('trips', { name: 'Trip updates', importance: Notifications.AndroidImportance.HIGH });
    }
    Notifications.setNotificationCategoryAsync('gate', [
      { identifier: 'open-pass', buttonTitle: 'Show pass', options: { opensAppToForeground: true } },
      { identifier: 'dismiss', buttonTitle: 'Dismiss', options: { isDestructive: true } },
    ]);
    const add = (notification: Notifications.Notification) => {
      const { title, body, data } = notification.request.content;
      setItems((current) =>
        current.some((item) => item.id === notification.request.identifier)
          ? current
          : [{ id: notification.request.identifier, title: title ?? '', body: body ?? '', date: notification.date, read: false, tripId: data?.tripId as string | undefined }, ...current],
      );
    };
    const received = Notifications.addNotificationReceivedListener(add);
    const response = Notifications.addNotificationResponseReceivedListener((event) => {
      add(event.notification);
      const tripId = event.notification.request.content.data?.tripId;
      if (typeof tripId === 'string') router.push({ pathname: '/trip/[id]', params: { id: tripId } });
    });
    return () => {
      received.remove();
      response.remove();
    };
  }, []);

  const unread = items.filter((item) => !item.read).length;
  useEffect(() => {
    Notifications.setBadgeCountAsync(unread);
  }, [unread]);

  const value: Value = {
    items,
    unread,
    markAllRead: () => setItems((current) => current.map((item) => ({ ...item, read: true }))),
    clear: () => {
      setItems([]);
      Notifications.dismissAllNotificationsAsync();
    },
  };
  return <InboxContext value={value}>{children}</InboxContext>;
}

export function useInbox() {
  const value = use(InboxContext);
  if (!value) throw new Error('useInbox outside InboxProvider');
  return value;
}

/** Asks for notification permission, explaining why first if the system would show its prompt. */
export async function ensureNotificationPermission() {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const next = await Notifications.requestPermissionsAsync();
  return next.granted;
}

export function scheduleTripReminder(trip: { id: string; city: string; flight: { code: string; gate: string } }, seconds: number) {
  return Notifications.scheduleNotificationAsync({
    content: {
      title: `${trip.flight.code} to ${trip.city} is boarding`,
      body: `Head to gate ${trip.flight.gate}. Your boarding pass is in Wayfarer.`,
      data: { tripId: trip.id },
      categoryIdentifier: 'gate',
      sound: true,
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, channelId: 'trips' },
  });
}
