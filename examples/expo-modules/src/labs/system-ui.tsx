import * as SystemUI from 'expo-system-ui';

import { Lab, LabButton } from './Lab';

export default function SystemUILab() {
  return (
    <Lab id="systemui" title="expo-system-ui">
      {(log) => (
        <>
          <LabButton id="systemui" label="Get" onPress={async () => log(await SystemUI.getBackgroundColorAsync())} />
          <LabButton id="systemui" label="Purple" onPress={async () => { await SystemUI.setBackgroundColorAsync('rebeccapurple'); log(await SystemUI.getBackgroundColorAsync()); }} />
          <LabButton id="systemui" label="Clear" onPress={async () => { await SystemUI.setBackgroundColorAsync(null); log(await SystemUI.getBackgroundColorAsync()); }} />
        </>
      )}
    </Lab>
  );
}
