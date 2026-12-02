import * as Localization from 'expo-localization';
import { Text } from 'react-native';

import { Lab, LabButton } from './Lab';

export default function LocalizationLab() {
  const [locale] = Localization.useLocales();
  const [calendar] = Localization.useCalendars();
  return (
    <Lab id="localization" title={`expo-localization · ${locale.languageTag}`}>
      {(log) => (
        <>
          <LabButton id="localization" label="Locale" onPress={() => log(JSON.stringify(Localization.getLocales()[0]))} />
          <LabButton id="localization" label="Calendar" onPress={() => log(JSON.stringify(Localization.getCalendars()[0]))} />
          <LabButton id="localization" label="Now" onPress={() => log({
            toString: new Date().toString(),
            toLocaleString: new Date().toLocaleString(),
            number: (1234567.891).toLocaleString(),
            resolved: Intl.DateTimeFormat().resolvedOptions().timeZone,
          })} />
          <Text testID="localization-live" style={{ fontSize: 12, opacity: 0.7 }}>
            {`${Localization.getLocales().map((each) => each.languageTag).join(', ')} · ${calendar.timeZone} · ${calendar.uses24hourClock ? '24h' : '12h'} · ${locale.measurementSystem} · ${locale.temperatureUnit}`}
          </Text>
        </>
      )}
    </Lab>
  );
}
