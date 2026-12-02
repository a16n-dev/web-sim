import { Accelerometer, Barometer, DeviceMotion, Gyroscope, LightSensor, Magnetometer, Pedometer } from 'expo-sensors';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

import { Lab, LabButton } from './Lab';

const round = (value: number) => Math.round(value * 100) / 100;

export default function SensorsLab() {
  const theme = useTheme();
  const [live, setLive] = useState(false);
  const [reading, setReading] = useState('');
  const [ticks, setTicks] = useState(0);
  useEffect(() => {
    if (!live) {
      return;
    }
    Accelerometer.setUpdateInterval(500);
    let count = 0;
    const subscription = Accelerometer.addListener(({ x, y, z }) => {
      count += 1;
      setTicks(count);
      setReading(`x ${round(x)}  y ${round(y)}  z ${round(z)}`);
    });
    return () => subscription.remove();
  }, [live]);
  const once = <T,>(sensor: { addListener: (listener: (value: T) => void) => { remove: () => void } }) =>
    new Promise<T>((resolve) => {
      const subscription = sensor.addListener((value) => {
        subscription.remove();
        resolve(value);
      });
    });
  return (
    <Lab id="sensors" title="expo-sensors">
      {(log) => (
        <>
          <LabButton id="sensors" label={live ? 'Stop' : 'Accelerometer'} onPress={() => setLive((value) => !value)} />
          <LabButton id="sensors" label="Available" onPress={async () => log(JSON.stringify({
            accelerometer: await Accelerometer.isAvailableAsync(), gyroscope: await Gyroscope.isAvailableAsync(),
            magnetometer: await Magnetometer.isAvailableAsync(), deviceMotion: await DeviceMotion.isAvailableAsync(),
            barometer: await Barometer.isAvailableAsync(), light: await LightSensor.isAvailableAsync(),
            pedometer: await Pedometer.isAvailableAsync(),
          }))} />
          <LabButton id="sensors" label="Motion" onPress={async () => {
            const motion = await once(DeviceMotion);
            log(JSON.stringify({
              gravity: [round(motion.accelerationIncludingGravity.x), round(motion.accelerationIncludingGravity.y), round(motion.accelerationIncludingGravity.z)],
              rotation: [round(motion.rotation.alpha), round(motion.rotation.beta), round(motion.rotation.gamma)],
              orientation: motion.orientation, interval: motion.interval,
            }));
          }} />
          <LabButton id="sensors" label="Others" onPress={async () => {
            const [gyro, magnet, pressure] = await Promise.all([once(Gyroscope), once(Magnetometer), once(Barometer)]);
            log(JSON.stringify({
              gyro: [round(gyro.x), round(gyro.y), round(gyro.z)],
              magnet: [round(magnet.x), round(magnet.y), round(magnet.z)],
              pressure: round(pressure.pressure), relativeAltitude: pressure.relativeAltitude,
            }));
          }} />
          <LabButton id="sensors" label="Steps today" onPress={async () => {
            const permission = await Pedometer.requestPermissionsAsync();
            if (!permission.granted) {
              log('denied');
              return;
            }
            const start = new Date();
            start.setHours(0, 0, 0, 0);
            try {
              log(JSON.stringify(await Pedometer.getStepCountAsync(start, new Date())));
            } catch (error) {
              log(`error: ${(error as Error).message}`);
            }
          }} />
          {reading !== '' && (
            <Text testID="sensors-live" style={{ color: theme.text, fontFamily: 'monospace', fontSize: 12, width: '100%' }}>
              {reading}  ({ticks})
            </Text>
          )}
        </>
      )}
    </Lab>
  );
}
