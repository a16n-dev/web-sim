import * as TrackingTransparency from 'expo-tracking-transparency';

import { Lab, LabButton } from './Lab';

export default function TrackingTransparencyLab() {
  return (
    <Lab id="tracking" title="expo-tracking-transparency">
      {(log) => (
        <>
          <LabButton id="tracking" label="Status" onPress={async () => log({ available: TrackingTransparency.isAvailable(), ...(await TrackingTransparency.getTrackingPermissionsAsync()) })} />
          <LabButton id="tracking" label="Request" onPress={async () => log(await TrackingTransparency.requestTrackingPermissionsAsync())} />
          <LabButton id="tracking" label="Advertising ID" onPress={() => log({ id: TrackingTransparency.getAdvertisingId() })} />
        </>
      )}
    </Lab>
  );
}
