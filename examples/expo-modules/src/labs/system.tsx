import { ActionSheetIOS, Alert } from 'react-native';

import { Lab, LabButton } from './Lab';

export default function SystemLab() {
  return (
    <Lab id="system" title="Alerts">
      {(log) => (
        <>
          <LabButton id="system" label="Alert" onPress={() => Alert.alert('Delete recipe?', 'This cannot be undone.', [
            { text: 'Cancel', style: 'cancel', onPress: () => log('cancel') },
            { text: 'Delete', style: 'destructive', onPress: () => log('delete') },
          ])} />
          <LabButton id="system" label="Three buttons" onPress={() => Alert.alert('Save changes?', undefined, [
            { text: 'Save', onPress: () => log('save') },
            { text: 'Discard', style: 'destructive', onPress: () => log('discard') },
            { text: 'Cancel', style: 'cancel', onPress: () => log('cancel') },
          ])} />
          <LabButton id="system" label="Prompt" onPress={() => Alert.prompt('Rename', 'Enter a new name', (text) => log(`renamed: ${text}`), 'plain-text', 'Pasta')} />
          <LabButton id="system" label="Action sheet" onPress={() => ActionSheetIOS.showActionSheetWithOptions(
            { options: ['Cancel', 'Share', 'Delete'], cancelButtonIndex: 0, destructiveButtonIndex: 2, title: 'Recipe' },
            (index) => log(`sheet: ${index}`),
          )} />
        </>
      )}
    </Lab>
  );
}
