import { CameraView, useCameraPermissions, useMicrophonePermissions, type CameraType } from 'expo-camera';
import { useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { Lab, LabButton } from './Lab';

export default function CameraLab() {
  const [camera, requestCamera] = useCameraPermissions();
  const [microphone, requestMicrophone] = useMicrophonePermissions();
  const [open, setOpen] = useState(false);
  const [facing, setFacing] = useState<CameraType>('back');
  const [picture, setPicture] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [torch, setTorch] = useState(false);
  const ref = useRef<CameraView>(null);
  return (
    <Lab id="camera" title="expo-camera">
      {(log) => (
        <>
          <LabButton id="camera" label="Status" onPress={() => log({ camera: camera?.status, microphone: microphone?.status })} />
          <LabButton id="camera" label="Camera permission" onPress={async () => log(await requestCamera())} />
          <LabButton id="camera" label="Mic permission" onPress={async () => log(await requestMicrophone())} />
          <LabButton id="camera" label={open ? 'Close' : 'Open'} onPress={() => setOpen(!open)} />
          <LabButton id="camera" label="Flip" onPress={() => setFacing(facing === 'back' ? 'front' : 'back')} />
          <LabButton id="camera" label={scanning ? 'Stop scanning' : 'Scan QR'} onPress={() => setScanning(!scanning)} />
          <LabButton id="camera" label={torch ? 'Torch off' : 'Torch on'} onPress={() => setTorch(!torch)} />
          <LabButton
            id="camera"
            label="Take picture"
            onPress={async () => {
              try {
                const photo = await ref.current?.takePictureAsync({ quality: 0.8 });
                setPicture(photo?.uri ?? null);
                log({ width: photo?.width, height: photo?.height, format: photo?.format, uri: photo?.uri.slice(0, 30) });
              } catch (error) {
                log(String(error));
              }
            }}
          />
          {open && (
            <View style={styles.row}>
              <View style={styles.preview}>
                <CameraView
                  ref={ref}
                  style={StyleSheet.absoluteFill}
                  facing={facing}
                  enableTorch={torch}
                  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                  onBarcodeScanned={scanning ? ({ type, data, bounds }) => log({ scanned: { type, data, bounds } }) : undefined}
                  onCameraReady={() => log('ready')}
                />
              </View>
              {picture && <Image testID="camera-picture" source={{ uri: picture }} style={styles.preview} />}
            </View>
          )}
        </>
      )}
    </Lab>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, width: '100%' },
  preview: { width: 150, height: 200, borderRadius: 12, overflow: 'hidden', backgroundColor: '#000' },
});
