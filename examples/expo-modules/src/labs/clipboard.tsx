import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { Platform, Text } from 'react-native';

import { Lab, LabButton } from './Lab';

/** A 1×1 PNG. */
const PIXELS = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

export default function ClipboardLab() {
  const [changes, setChanges] = useState<string[]>([]);
  useEffect(() => {
    const subscription = Clipboard.addClipboardListener(({ contentTypes }) => setChanges((list) => [...list.slice(-2), contentTypes.join('+') || 'empty']));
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
          <LabButton id="clipboard" label="Copy image" onPress={() => attempt(log, () => Clipboard.setImageAsync(PIXELS))} />
          <LabButton id="clipboard" label="Paste image" onPress={() => attempt(log, async () => {
            const image = await Clipboard.getImageAsync({ format: 'png' });
            return image && { size: image.size, data: `${image.data.slice(0, 32)}…` };
          })} />
          {Platform.OS === 'ios' && (
            <>
              <LabButton id="clipboard" label="Copy URL" onPress={() => attempt(log, () => Clipboard.setUrlAsync('https://expo.dev'))} />
              <LabButton id="clipboard" label="Paste URL" onPress={() => attempt(log, () => Clipboard.getUrlAsync())} />
            </>
          )}
          <Text testID="clipboard-changes" style={{ fontSize: 12, opacity: 0.7 }}>{`changes: ${changes.length ? changes.join(' · ') : 'none'}`}</Text>
        </>
      )}
    </Lab>
  );
}
