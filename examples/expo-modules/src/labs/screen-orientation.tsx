import * as ScreenOrientation from 'expo-screen-orientation';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';

import { Lab, LabButton } from './Lab';

export default function ScreenOrientationLab() {
  const [changes, setChanges] = useState<string[]>([]);
  useEffect(() => {
    const subscription = ScreenOrientation.addOrientationChangeListener(({ orientationInfo, orientationLock }) =>
      setChanges((current) => [...current.slice(-2), `${ScreenOrientation.Orientation[orientationInfo.orientation]} (lock ${ScreenOrientation.OrientationLock[orientationLock]})`]),
    );
    return () => ScreenOrientation.removeOrientationChangeListener(subscription);
  }, []);
  return (
    <Lab id="orientation" title="expo-screen-orientation">
      {(log) => (
        <>
          <LabButton id="orientation" label="Landscape" onPress={async () => { await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE_LEFT); log('locked'); }} />
          <LabButton id="orientation" label="Portrait" onPress={async () => { await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP); log('locked'); }} />
          <LabButton id="orientation" label="Upside down" onPress={async () => { try { await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_DOWN); log('locked'); } catch (error) { log(String(error)); } }} />
          <LabButton id="orientation" label="Platform lock" onPress={async () => {
            await ScreenOrientation.lockPlatformAsync({ screenOrientationArrayIOS: [ScreenOrientation.Orientation.LANDSCAPE_RIGHT], screenOrientationConstantAndroid: 6 });
            log(await ScreenOrientation.getPlatformOrientationLockAsync());
          }} />
          <LabButton id="orientation" label="Unlock" onPress={async () => { await ScreenOrientation.unlockAsync(); log('unlocked'); }} />
          <LabButton id="orientation" label="Get" onPress={async () => log({
            orientation: ScreenOrientation.Orientation[await ScreenOrientation.getOrientationAsync()],
            lock: ScreenOrientation.OrientationLock[await ScreenOrientation.getOrientationLockAsync()],
          })} />
          <Text testID="orientation-changes" style={{ fontSize: 12, opacity: 0.7 }}>{changes.join(' · ') || ' '}</Text>
        </>
      )}
    </Lab>
  );
}
