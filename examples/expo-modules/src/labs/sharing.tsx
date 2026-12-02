import * as Sharing from 'expo-sharing';

import { Lab, LabButton } from './Lab';

export default function SharingLab() {
  return (
    <Lab id="sharing" title="expo-sharing">
      {(log) => (
        <>
          <LabButton id="sharing" label="Available" onPress={async () => log(await Sharing.isAvailableAsync())} />
          <LabButton id="sharing" label="Share file" onPress={async () => {
            await Sharing.shareAsync('file:///data/user/0/app/cache/pasta-al-limone.pdf', { mimeType: 'application/pdf', dialogTitle: 'Share recipe' });
            log('resolved');
          }} />
          <LabButton id="sharing" label="Share link" onPress={async () => { await Sharing.shareAsync('https://example.com/recipes/42'); log('resolved'); }} />
        </>
      )}
    </Lab>
  );
}
