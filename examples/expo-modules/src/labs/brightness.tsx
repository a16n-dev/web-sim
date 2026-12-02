import * as Brightness from 'expo-brightness';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { Lab, LabButton } from './Lab';

export default function BrightnessLab() {
  const [level, setLevel] = useState<number | null>(null);
  useEffect(() => {
    Brightness.getBrightnessAsync().then(setLevel);
    const subscription = Brightness.addBrightnessListener(({ brightness }) => setLevel(brightness));
    return () => subscription.remove();
  }, []);
  const set = async (value: number) => {
    await Brightness.setBrightnessAsync(value);
    setLevel(await Brightness.getBrightnessAsync());
  };
  return (
    <Lab id="brightness" title={`expo-brightness · ${level === null ? '…' : Math.round(level * 100)}%`}>
      {(log) => (
        <>
          <LabButton id="brightness" label="Dim" onPress={() => set(0.1)} />
          <LabButton id="brightness" label="Half" onPress={() => set(0.5)} />
          <LabButton id="brightness" label="Full" onPress={() => set(1)} />
          <LabButton id="brightness" label="System" onPress={async () => log(JSON.stringify({
            system: await Brightness.getSystemBrightnessAsync(),
            mode: await Brightness.getSystemBrightnessModeAsync(),
            usingSystem: await Brightness.isUsingSystemBrightnessAsync(),
          }))} />
          {Platform.OS === 'android' && (
            <LabButton id="brightness" label="Restore" onPress={async () => {
              await Brightness.restoreSystemBrightnessAsync();
              setLevel(await Brightness.getBrightnessAsync());
            }} />
          )}
        </>
      )}
    </Lab>
  );
}
