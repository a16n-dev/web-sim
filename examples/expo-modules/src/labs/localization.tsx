import * as Localization from 'expo-localization';

import { Lab, LabButton } from './Lab';

export default function LocalizationLab() {
  const [locale] = Localization.useLocales();
  return (
    <Lab id="localization" title={`expo-localization · ${locale.languageTag}`}>
      {(log) => (
        <>
          <LabButton id="localization" label="Locale" onPress={() => log(JSON.stringify(Localization.getLocales()[0]))} />
          <LabButton id="localization" label="Calendar" onPress={() => log(JSON.stringify(Localization.getCalendars()[0]))} />
        </>
      )}
    </Lab>
  );
}
