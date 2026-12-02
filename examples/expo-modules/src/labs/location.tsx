import * as Location from 'expo-location';
import { useEffect, useRef } from 'react';

import { Lab, LabButton } from './Lab';

export default function LocationLab() {
  const watch = useRef<Location.LocationSubscription | null>(null);
  useEffect(() => () => watch.current?.remove(), []);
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
            <LabButton id="location" label="Position" onPress={attempt(async () => (await Location.getCurrentPositionAsync()).coords)} />
            <LabButton
              id="location"
              label="Watch"
              onPress={attempt(async () => {
                watch.current?.remove();
                let updates = 0;
                watch.current = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 1000 }, (location) =>
                  log({ updates: ++updates, latitude: location.coords.latitude, longitude: location.coords.longitude }),
                );
                return 'watching';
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
          </>
        );
      }}
    </Lab>
  );
}
