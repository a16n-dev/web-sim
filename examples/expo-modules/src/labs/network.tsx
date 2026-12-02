import * as Network from 'expo-network';
import { Platform } from 'react-native';

import { Lab, LabButton } from './Lab';

export default function NetworkLab() {
  const state = Network.useNetworkState();
  return (
    <Lab id="network" title={`expo-network · ${state.type ?? '…'}`}>
      {(log) => (
        <>
          <LabButton id="network" label="State" onPress={async () => log(JSON.stringify(await Network.getNetworkStateAsync()))} />
          <LabButton id="network" label="IP" onPress={async () => log(await Network.getIpAddressAsync())} />
          {Platform.OS === 'android' && (
            <LabButton id="network" label="Airplane" onPress={async () => log(String(await Network.isAirplaneModeEnabledAsync()))} />
          )}
        </>
      )}
    </Lab>
  );
}
