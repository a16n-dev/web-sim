import * as NavigationBar from 'expo-navigation-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';

import { Lab, LabButton } from './Lab';

export default function NavigationBarLab() {
  const visibility = NavigationBar.useVisibility();
  const [events, setEvents] = useState<string[]>([]);
  useEffect(() => {
    try {
      const subscription = NavigationBar.addVisibilityListener(({ visibility }) => setEvents((current) => [...current.slice(-2), visibility]));
      return () => subscription.remove();
    } catch (error) {
      setEvents([String(error)]);
    }
  }, []);
  return (
    <Lab id="navbar" title="expo-navigation-bar · expo-system-ui">
      {(log) => (
        <>
          <LabButton id="navbar" label="Hide" onPress={async () => { await NavigationBar.setVisibilityAsync('hidden'); log(await NavigationBar.getVisibilityAsync()); }} />
          <LabButton id="navbar" label="Show" onPress={async () => { await NavigationBar.setVisibilityAsync('visible'); log(await NavigationBar.getVisibilityAsync()); }} />
          <LabButton id="navbar" label="Light buttons" onPress={() => { NavigationBar.setStyle('light'); log('light'); }} />
          <LabButton id="navbar" label="Dark buttons" onPress={() => { NavigationBar.setStyle('dark'); log('dark'); }} />
          <LabButton id="navbar" label="Background" onPress={async () => { await SystemUI.setBackgroundColorAsync('rebeccapurple'); log(await SystemUI.getBackgroundColorAsync()); }} />
          <LabButton id="navbar" label="Clear background" onPress={async () => { await SystemUI.setBackgroundColorAsync(null); log(await SystemUI.getBackgroundColorAsync()); }} />
          <Text testID="navbar-events" style={{ fontSize: 12, opacity: 0.7 }}>{`visibility: ${visibility} ${events.join(' · ')}`}</Text>
        </>
      )}
    </Lab>
  );
}
