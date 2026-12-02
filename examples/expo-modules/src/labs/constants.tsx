import Constants from 'expo-constants';

import { Lab, LabButton } from './Lab';

export default function ConstantsLab() {
  return (
    <Lab id="constants" title="expo-constants">
      {(log) => (
        <>
          <LabButton id="constants" label="Device" onPress={() => log(JSON.stringify({
            statusBarHeight: Constants.statusBarHeight, deviceName: Constants.deviceName,
            executionEnvironment: Constants.executionEnvironment, appOwnership: Constants.appOwnership,
            platform: Constants.platform, linkingUri: Constants.linkingUri,
          }))} />
          <LabButton id="constants" label="Config" onPress={() => log(JSON.stringify({
            name: Constants.expoConfig?.name, slug: Constants.expoConfig?.slug, version: Constants.expoConfig?.version,
            scheme: Constants.expoConfig?.scheme, plugins: Constants.expoConfig?.plugins?.length,
          }))} />
          <LabButton id="constants" label="User agent" onPress={async () => log((await Constants.getWebViewUserAgentAsync()) ?? 'null')} />
        </>
      )}
    </Lab>
  );
}
