import * as Haptics from 'expo-haptics';

import { Lab, LabButton } from './Lab';

export default function HapticsLab() {
  return (
    <Lab id="haptics" title="expo-haptics">
      {() => (
        <>
          <LabButton id="haptics" label="Light" onPress={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)} />
          <LabButton id="haptics" label="Heavy" onPress={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)} />
          <LabButton id="haptics" label="Selection" onPress={() => Haptics.selectionAsync()} />
          <LabButton id="haptics" label="Success" onPress={() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)} />
          <LabButton id="haptics" label="Error" onPress={() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)} />
        </>
      )}
    </Lab>
  );
}
