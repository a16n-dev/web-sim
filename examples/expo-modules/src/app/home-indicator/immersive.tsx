import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

/** Asks for the indicator auto-hidden: it fades a few seconds after a touch. Light over this dark screen. */
export default function Immersive() {
  return (
    <View style={styles.screen}>
      <Text style={styles.text}>The indicator fades out here, and comes back on a touch.</Text>
      <Pressable testID="home-indicator-back" onPress={() => router.back()} style={styles.button}>
        <Text style={styles.buttonText}>Back</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, backgroundColor: '#101418' },
  text: { color: '#fff', fontSize: 15, textAlign: 'center', paddingHorizontal: 32 },
  button: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, backgroundColor: '#fff' },
  buttonText: { color: '#101418', fontWeight: '600' },
});
