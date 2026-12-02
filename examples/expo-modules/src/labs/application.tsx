import * as Application from 'expo-application';
import { Platform } from 'react-native';

import { Lab, LabButton } from './Lab';

export default function ApplicationLab() {
  return (
    <Lab id="application" title="expo-application">
      {(log) => (
        <>
          <LabButton id="application" label="App" onPress={() => log(JSON.stringify({
            applicationName: Application.applicationName, applicationId: Application.applicationId,
            nativeApplicationVersion: Application.nativeApplicationVersion, nativeBuildVersion: Application.nativeBuildVersion,
          }))} />
          <LabButton id="application" label="Install" onPress={async () => log(JSON.stringify({
            installed: (await Application.getInstallationTimeAsync()).toISOString(),
            ...(Platform.OS === 'ios'
              ? { idfv: await Application.getIosIdForVendorAsync(), releaseType: await Application.getIosApplicationReleaseTypeAsync() }
              : { androidId: Application.getAndroidId(), referrer: await Application.getInstallReferrerAsync() }),
          }))} />
        </>
      )}
    </Lab>
  );
}
