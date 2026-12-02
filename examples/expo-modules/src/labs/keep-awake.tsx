import * as KeepAwake from 'expo-keep-awake';

import { Lab, LabButton } from './Lab';

export default function KeepAwakeLab() {
  const attempt = async (log: (value: unknown) => void, run: () => Promise<unknown>) => {
    try {
      log((await run()) ?? 'ok');
    } catch (error) {
      log(`error: ${String(error)}`);
    }
  };
  return (
    <Lab id="keepawake" title="expo-keep-awake">
      {(log) => (
        <>
          <LabButton id="keepawake" label="Available" onPress={() => attempt(log, () => KeepAwake.isAvailableAsync())} />
          <LabButton id="keepawake" label="Activate" onPress={() => attempt(log, () => KeepAwake.activateKeepAwakeAsync('lab'))} />
          <LabButton id="keepawake" label="Deactivate" onPress={() => attempt(log, () => KeepAwake.deactivateKeepAwake('lab'))} />
          <LabButton id="keepawake" label="Deactivate unknown" onPress={() => attempt(log, () => KeepAwake.deactivateKeepAwake('nope'))} />
        </>
      )}
    </Lab>
  );
}
