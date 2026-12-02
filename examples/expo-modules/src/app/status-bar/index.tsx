import { Link } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

/** A dark band and a light one: scroll, and the status bar turns dark over the light content. */
export default function StatusBarIndex() {
  return (
    <ScrollView testID="status-bar-scroll">
      <View style={[styles.band, { backgroundColor: '#14161c' }]}>
        <Text style={[styles.text, { color: '#fff' }]}>Dark content: the status bar is light.</Text>
      </View>
      <View style={[styles.band, { backgroundColor: '#f4f1ea' }]}>
        <Text style={styles.text}>Light content: the status bar is dark.</Text>
        <Link href="/status-bar/light" asChild>
          <Pressable testID="status-bar-light" style={styles.button}>
            <Text style={styles.buttonText}>Open a screen that asks for light content</Text>
          </Pressable>
        </Link>
      </View>
      <View style={[styles.band, { backgroundColor: '#14161c' }]} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  band: { height: 520, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  text: { fontSize: 15 },
  button: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, backgroundColor: '#222' },
  buttonText: { color: '#fff', fontWeight: '600' },
});
