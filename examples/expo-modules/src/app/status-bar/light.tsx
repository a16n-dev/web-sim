import { StyleSheet, Text, View } from 'react-native';

/** Asks for light content over a light screen: iOS honours the screen's style over the content under the bar. */
export default function StatusBarLight() {
  return (
    <View style={[styles.screen, { backgroundColor: '#f4f1ea' }]}>
      <Text style={styles.text}>statusBarStyle: 'light' holds the bar light here.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  text: { fontSize: 15 },
});
