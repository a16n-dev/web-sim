import * as SMS from 'expo-sms';

import { Lab, LabButton } from './Lab';

export default function SMSLab() {
  return (
    <Lab id="sms" title="expo-sms">
      {(log) => (
        <>
          <LabButton id="sms" label="Available" onPress={async () => log(await SMS.isAvailableAsync())} />
          <LabButton id="sms" label="Send" onPress={async () => log(await SMS.sendSMSAsync(['0412 345 678', '0498 765 432'], 'Dinner at 7? Bringing the pasta.'))} />
        </>
      )}
    </Lab>
  );
}
