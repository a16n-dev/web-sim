import * as Location from 'expo-location';
import { useEffect, useRef, useState } from 'react';
import { Text } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

import { Lab, LabButton } from './Lab';

export default function LocationLab() {
  const theme = useTheme();
  const watch = useRef<Location.LocationSubscription | null>(null);
  const compass = useRef<Location.LocationSubscription | null>(null);
  const [live, setLive] = useState('');
  const [heading, setHeading] = useState<number | null>(null);
  useEffect(() => () => {
    watch.current?.remove();
    compass.current?.remove();
  }, []);
  return (
    <Lab id="location" title="expo-location">
      {(log) => {
        const attempt = (run: () => Promise<unknown>) => async () => {
          try {
            log(await run());
          } catch (error) {
            log(String(error));
          }
        };
        return (
          <>
            <LabButton id="location" label="Foreground" onPress={attempt(() => Location.requestForegroundPermissionsAsync())} />
            <LabButton id="location" label="Background" onPress={attempt(() => Location.requestBackgroundPermissionsAsync())} />
            <LabButton id="location" label="Services" onPress={attempt(async () => ({
              enabled: await Location.hasServicesEnabledAsync(),
              provider: await Location.getProviderStatusAsync(),
            }))} />
            <LabButton id="location" label="Position" onPress={attempt(async () => (await Location.getCurrentPositionAsync()).coords)} />
            <LabButton
              id="location"
              label="Watch"
              onPress={attempt(async () => {
                watch.current?.remove();
                let updates = 0;
                watch.current = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 1000 }, ({ coords }) =>
                  setLive(
                    `#${++updates}  ${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}  ${Math.round(coords.heading ?? -1)}°  ${(coords.speed ?? -1).toFixed(1)} m/s`,
                  ),
                );
                return 'watching';
              })}
            />
            <LabButton
              id="location"
              label="Compass"
              onPress={attempt(async () => {
                compass.current?.remove();
                compass.current = await Location.watchHeadingAsync((value) => setHeading(Math.round(value.trueHeading)));
                return 'watching heading';
              })}
            />
            <LabButton
              id="location"
              label="Reverse geocode"
              onPress={attempt(async () => {
                const { coords } = await Location.getCurrentPositionAsync();
                return (await Location.reverseGeocodeAsync(coords))[0];
              })}
            />
            <LabButton id="location" label="Geocode" onPress={attempt(() => Location.geocodeAsync('Times Square, New York'))} />
            {(live !== '' || heading !== null) && (
              <Text testID="location-live" style={{ color: theme.text, fontFamily: 'monospace', fontSize: 12, width: '100%' }}>
                {live}
                {heading !== null && `${live === '' ? '' : '\n'}compass ${heading}°`}
              </Text>
            )}
          </>
        );
      }}
    </Lab>
  );
}
