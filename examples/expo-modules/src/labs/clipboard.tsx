import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';

import { Lab, LabButton } from './Lab';

export default function ClipboardLab() {
  const [changes, setChanges] = useState(0);
  useEffect(() => {
    const subscription = Clipboard.addClipboardListener(() => setChanges((count) => count + 1));
    return () => subscription.remove();
  }, []);
  const attempt = async (log: (value: unknown) => void, run: () => Promise<unknown>) => {
    try {
      log(await run());
    } catch (error) {
      log(`error: ${String(error)}`);
    }
  };
  return (
    <Lab id="clipboard" title="expo-clipboard">
      {(log) => (
        <>
          <LabButton id="clipboard" label="Copy" onPress={() => attempt(log, () => Clipboard.setStringAsync('Pasta al limone'))} />
          <LabButton id="clipboard" label="Paste" onPress={() => attempt(log, () => Clipboard.getStringAsync())} />
          <LabButton id="clipboard" label="Has string" onPress={() => attempt(log, () => Clipboard.hasStringAsync())} />
          <Text testID="clipboard-changes" style={{ fontSize: 12, opacity: 0.7 }}>{`changes: ${changes}`}</Text>
        </>
      )}
    </Lab>
  );
}
