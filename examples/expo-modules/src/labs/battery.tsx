import * as Battery from 'expo-battery';

import { Lab, LabButton } from './Lab';

export default function BatteryLab() {
  const power = Battery.usePowerState();
  return (
    <Lab id="battery" title={`expo-battery · ${Math.round(power.batteryLevel * 100)}%`}>
      {(log) => (
        <>
          <LabButton id="battery" label="Power state" onPress={async () => log(JSON.stringify({
            ...(await Battery.getPowerStateAsync()), available: await Battery.isAvailableAsync(),
          }))} />
          <LabButton id="battery" label="Optimization" onPress={async () => log(String(await Battery.isBatteryOptimizationEnabledAsync()))} />
        </>
      )}
    </Lab>
  );
}
