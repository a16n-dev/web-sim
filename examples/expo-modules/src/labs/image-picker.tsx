import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { Lab, LabButton } from './Lab';

function summary(result: ImagePicker.ImagePickerResult) {
  return result.canceled
    ? { canceled: true }
    : { canceled: false, assets: result.assets.map(({ assetId, width, height, fileName, fileSize, mimeType }) => ({ assetId, width, height, fileName, fileSize, mimeType })) };
}

export default function ImagePickerLab() {
  const [uris, setUris] = useState<string[]>([]);
  return (
    <Lab id="picker" title="expo-image-picker">
      {(log) => {
        const show = (result: ImagePicker.ImagePickerResult) => {
          log(summary(result));
          if (!result.canceled) setUris(result.assets.map((asset) => asset.uri));
        };
        return (
          <>
            <LabButton id="picker" label="Pick photo" onPress={async () => show(await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] }))} />
            <LabButton id="picker" label="Pick square" onPress={async () => show(await ImagePicker.launchImageLibraryAsync({ allowsEditing: true, aspect: [1, 1] }))} />
            <LabButton
              id="picker"
              label="Pick several"
              onPress={async () => show(await ImagePicker.launchImageLibraryAsync({ allowsMultipleSelection: true, selectionLimit: 3, orderedSelection: true }))}
            />
            <LabButton id="picker" label="Camera permission" onPress={async () => log(await ImagePicker.requestCameraPermissionsAsync())} />
            <LabButton id="picker" label="Library permission" onPress={async () => log(await ImagePicker.requestMediaLibraryPermissionsAsync())} />
            <LabButton
              id="picker"
              label="Take photo"
              onPress={async () => {
                try {
                  show(await ImagePicker.launchCameraAsync({ quality: 0.8 }));
                } catch (error) {
                  log(String(error));
                }
              }}
            />
            {uris.length > 0 && (
              <View style={styles.row}>
                {uris.map((uri, index) => (
                  <Image key={index} testID={`picker-image-${index}`} source={{ uri }} style={styles.thumb} />
                ))}
              </View>
            )}
          </>
        );
      }}
    </Lab>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', width: '100%' },
  thumb: { width: 96, height: 96, borderRadius: 8, resizeMode: 'cover' },
});
