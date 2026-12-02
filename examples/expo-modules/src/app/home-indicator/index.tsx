import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

/** Shows the indicator, dark over this light screen. */
export default function HomeIndicatorIndex() {
  return (
    <View style={[styles.screen, { backgroundColor: '#f4f1ea' }]}>
      <Text style={styles.text}>The indicator stays on this screen.</Text>
      <Link href="/home-indicator/immersive" asChild>
        <Pressable testID="home-indicator-immersive" style={styles.button}>
          <Text style={styles.buttonText}>Open an immersive screen</Text>
        </Pressable>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  text: { fontSize: 15 },
  button: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, backgroundColor: '#222' },
  buttonText: { color: '#fff', fontWeight: '600' },
});
