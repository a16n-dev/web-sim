import * as SecureStore from 'expo-secure-store';

import { Lab, LabButton } from './Lab';

export default function SecureStoreLab() {
  return (
    <Lab id="securestore" title="expo-secure-store">
      {(log) => (
        <>
          <LabButton id="securestore" label="Save" onPress={async () => {
            await SecureStore.setItemAsync('token', `tok_${Date.now()}`);
            log('saved');
          }} />
          <LabButton id="securestore" label="Read" onPress={async () => log(String(await SecureStore.getItemAsync('token')))} />
          <LabButton id="securestore" label="Read sync" onPress={() => log(String(SecureStore.getItem('token')))} />
          <LabButton id="securestore" label="Delete" onPress={async () => {
            await SecureStore.deleteItemAsync('token');
            log('deleted');
          }} />
          <LabButton id="securestore" label="Save locked" onPress={async () => {
            await SecureStore.setItemAsync('secret', 'open sesame', { requireAuthentication: true, authenticationPrompt: 'Unlock your secret' });
            log('saved locked');
          }} />
          <LabButton id="securestore" label="Read locked" onPress={async () => {
            try {
              log(String(await SecureStore.getItemAsync('secret', { requireAuthentication: true, authenticationPrompt: 'Unlock your secret' })));
            } catch (error) {
              log(`error: ${(error as Error).message}`);
            }
          }} />
        </>
      )}
    </Lab>
  );
}
