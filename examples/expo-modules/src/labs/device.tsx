import * as Device from 'expo-device';

import { Lab, LabButton } from './Lab';

export default function DeviceLab() {
  return (
    <Lab id="device" title="expo-device">
      {(log) => (
        <>
          <LabButton id="device" label="Model" onPress={() => log(JSON.stringify({
            isDevice: Device.isDevice, brand: Device.brand, manufacturer: Device.manufacturer, modelName: Device.modelName,
            modelId: Device.modelId, designName: Device.designName, productName: Device.productName, deviceType: Device.deviceType,
            deviceName: Device.deviceName,
          }))} />
          <LabButton id="device" label="OS" onPress={() => log(JSON.stringify({
            osName: Device.osName, osVersion: Device.osVersion, osBuildId: Device.osBuildId,
            platformApiLevel: Device.platformApiLevel, osBuildFingerprint: Device.osBuildFingerprint,
          }))} />
          <LabButton id="device" label="Hardware" onPress={async () => log(JSON.stringify({
            totalMemory: Device.totalMemory, deviceYearClass: Device.deviceYearClass,
            supportedCpuArchitectures: Device.supportedCpuArchitectures,
            uptimeHours: Math.round((await Device.getUptimeAsync()) / 36e5),
            rooted: await Device.isRootedExperimentalAsync(),
          }))} />
        </>
      )}
    </Lab>
  );
}
