import * as Calendar from 'expo-calendar';
import * as LegacyCalendar from 'expo-calendar/legacy';

import { Lab, LabButton } from './Lab';

const week = () => {
  const start = new Date();
  const end = new Date(start.getTime() + 7 * 86_400_000);
  return [start, end] as const;
};

export default function CalendarLab() {
  return (
    <Lab id="calendar" title="expo-calendar">
      {(log) => {
        const attempt = (run: () => Promise<unknown>) => async () => {
          try {
            log(await run());
          } catch (error) {
            log(String(error));
          }
        };
        return (
          <>
            <LabButton id="calendar" label="Permission" onPress={attempt(() => Calendar.requestCalendarPermissions())} />
            <LabButton id="calendar" label="Reminders permission" onPress={attempt(() => Calendar.requestRemindersPermissions())} />
            <LabButton
              id="calendar"
              label="Calendars"
              onPress={attempt(async () => (await Calendar.getCalendars()).map((calendar) => `${calendar.title} ${calendar.color}`))}
            />
            <LabButton
              id="calendar"
              label="This week"
              onPress={attempt(async () => {
                const calendars = await Calendar.getCalendars();
                const [start, end] = week();
                const events = await Calendar.listEvents(calendars, start, end);
                return events.slice(0, 5).map((event) => `${new Date(event.startDate).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })} ${event.title}`);
              })}
            />
            <LabButton
              id="calendar"
              label="Create"
              onPress={attempt(async () => {
                const [calendar] = await Calendar.getCalendars();
                const start = new Date(Date.now() + 2 * 86_400_000);
                const event = await calendar.createEvent({ title: 'Cook pasta night', startDate: start, endDate: new Date(start.getTime() + 7_200_000) });
                return { id: event.id, title: event.title, calendar: calendar.title };
              })}
            />
            <LabButton
              id="calendar"
              label="Reminders"
              onPress={attempt(async () => {
                const [list] = await Calendar.getCalendars(Calendar.EntityTypes.REMINDER);
                return (await list.listReminders()).map((reminder) => `${reminder.completed ? '✓' : '○'} ${reminder.title}`);
              })}
            />
            <LabButton
              id="calendar"
              label="Legacy"
              onPress={attempt(async () => {
                const calendars = await LegacyCalendar.getCalendarsAsync(LegacyCalendar.EntityTypes.EVENT);
                const [start, end] = week();
                const events = await LegacyCalendar.getEventsAsync(calendars.map((calendar) => calendar.id), start, end);
                return { calendars: calendars.length, events: events.length, first: events[0]?.title };
              })}
            />
          </>
        );
      }}
    </Lab>
  );
}
