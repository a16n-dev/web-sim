import * as LocalAuthentication from 'expo-local-authentication';

import { Lab, LabButton } from './Lab';

export default function LocalAuthenticationLab() {
  return (
    <Lab id="auth" title="expo-local-authentication">
      {(log) => (
        <>
          <LabButton
            id="auth"
            label="Hardware"
            onPress={async () =>
              log({
                hasHardware: await LocalAuthentication.hasHardwareAsync(),
                isEnrolled: await LocalAuthentication.isEnrolledAsync(),
                types: await LocalAuthentication.supportedAuthenticationTypesAsync(),
                level: await LocalAuthentication.getEnrolledLevelAsync(),
              })
            }
          />
          <LabButton id="auth" label="Authenticate" onPress={async () => log(await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock your recipes' }))} />
        </>
      )}
    </Lab>
  );
}
