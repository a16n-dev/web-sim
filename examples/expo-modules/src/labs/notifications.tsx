import * as Notifications from 'expo-notifications';
import { useEffect, useState } from 'react';
import { Platform, Text } from 'react-native';

import { Lab, LabButton } from './Lab';

export default function NotificationsLab() {
  const last = Notifications.useLastNotificationResponse();
  const [events, setEvents] = useState<string[]>([]);
  const [suppress, setSuppress] = useState(false);

  useEffect(() => {
    const push = (line: string) => setEvents((current) => [...current.slice(-3), line]);
    const received = Notifications.addNotificationReceivedListener((n) => push(`received ${n.request.identifier}`));
    const response = Notifications.addNotificationResponseReceivedListener((r) => push(`tapped ${r.notification.request.identifier}`));
    return () => {
      received.remove();
      response.remove();
    };
  }, []);

  useEffect(() => {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: !suppress, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: true }),
    });
    return () => Notifications.setNotificationHandler(null);
  }, [suppress]);

  return (
    <Lab id="notifications" title="Notifications">
      {(log) => (
        <>
          <LabButton id="notifications" label="Permission" onPress={async () => log(await Notifications.getPermissionsAsync())} />
          <LabButton id="notifications" label="Request" onPress={async () => log(await Notifications.requestPermissionsAsync())} />
          <LabButton id="notifications" label="Now" onPress={async () => log(await Notifications.scheduleNotificationAsync({
            identifier: 'now',
            content: { title: 'Dinner is ready', body: 'Pasta al limone, 20 minutes', data: { recipe: 42 }, badge: 3 },
            trigger: null,
          }))} />
          <LabButton id="notifications" label="In 3s" onPress={async () => log(await Notifications.scheduleNotificationAsync({
            identifier: 'later',
            content: { title: 'Timer', subtitle: 'Step 4', body: 'Take the pan off the heat' },
            trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 3 },
          }))} />
          <LabButton id="notifications" label="Date" onPress={async () => log(await Notifications.scheduleNotificationAsync({
            identifier: 'date',
            content: { title: 'Date trigger', body: 'Five seconds from now' },
            trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: Date.now() + 5000 },
          }))} />
          <LabButton id="notifications" label="Daily" onPress={async () => log(await Notifications.scheduleNotificationAsync({
            identifier: 'daily',
            content: { title: 'Plan tomorrow' },
            trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: 18, minute: 30 },
          }))} />
          <LabButton id="notifications" label="Scheduled" onPress={async () => log((await Notifications.getAllScheduledNotificationsAsync()).map((r) => [r.identifier, r.trigger]))} />
          <LabButton id="notifications" label="Next daily" onPress={async () => log(new Date((await Notifications.getNextTriggerDateAsync({ type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: 18, minute: 30 }))!).toString())} />
          <LabButton id="notifications" label="Cancel all" onPress={async () => { await Notifications.cancelAllScheduledNotificationsAsync(); log((await Notifications.getAllScheduledNotificationsAsync()).length); }} />
          <LabButton id="notifications" label="Presented" onPress={async () => log((await Notifications.getPresentedNotificationsAsync()).map((n) => n.request.identifier))} />
          <LabButton id="notifications" label="Dismiss all" onPress={async () => { await Notifications.dismissAllNotificationsAsync(); log((await Notifications.getPresentedNotificationsAsync()).length); }} />
          <LabButton id="notifications" label="Badge" onPress={async () => log(await Notifications.getBadgeCountAsync())} />
          <LabButton id="notifications" label="Set badge 7" onPress={async () => log([await Notifications.setBadgeCountAsync(7), await Notifications.getBadgeCountAsync()])} />
          <LabButton id="notifications" label="Tokens" onPress={async () => log([await Notifications.getDevicePushTokenAsync(), await Notifications.getExpoPushTokenAsync({ projectId: 'lab' })])} />
          <LabButton id="notifications" label="Last response" onPress={async () => log(Notifications.getLastNotificationResponse()?.notification.request.content ?? null)} />
          <LabButton id="notifications" label={suppress ? 'Banners off' : 'Banners on'} onPress={() => setSuppress((value) => !value)} />
          <LabButton id="notifications" label="Category" onPress={async () => {
            await Notifications.setNotificationCategoryAsync('reply', [{ identifier: 'reply', buttonTitle: 'Reply', textInput: { submitButtonTitle: 'Send', placeholder: 'Message' } }]);
            log(await Notifications.getNotificationCategoriesAsync());
          }} />
          <LabButton id="notifications" label="Channel" onPress={async () => {
            await Notifications.setNotificationChannelGroupAsync('cooking', { name: 'Cooking' });
            await Notifications.setNotificationChannelAsync('timers', { name: 'Timers', importance: Notifications.AndroidImportance.HIGH, groupId: 'cooking' });
            log([Platform.OS, (await Notifications.getNotificationChannelsAsync()).map((c) => [c.id, c.importance, c.groupId]), (await Notifications.getNotificationChannelGroupsAsync()).map((g) => [g.id, g.channels.length])]);
          }} />
          <Text testID="notifications-events" style={{ fontSize: 12, opacity: 0.7 }}>
            {events.join(' · ') || ' '}
            {last ? `  last: ${last.notification.request.identifier}` : ''}
          </Text>
        </>
      )}
    </Lab>
  );
}
