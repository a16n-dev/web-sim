import * as LocalAuthentication from 'expo-local-authentication';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui';
import { useSession } from '@/lib/session';
import { fonts } from '@/lib/theme';

/** Covers the app at launch while the biometric lock is on, and asks for Face ID / fingerprint straight away. */
export function LockScreen() {
  const { unlock, signOut, session } = useSession();
  const [kind, setKind] = useState('Face ID');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    LocalAuthentication.supportedAuthenticationTypesAsync().then((types) => {
      if (!types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) setKind(types.length ? 'fingerprint' : 'passcode');
    });
    unlock().then((ok) => setFailed(!ok));
  }, []);

  return (
    <View testID="lock-screen" style={styles.cover}>
      <StatusBar style="light" />
      <SymbolView name="lock.fill" size={44} tintColor="#fff" />
      <Text style={styles.title}>Wayfarer is locked</Text>
      <Text style={styles.subtitle}>{failed ? 'That didn’t work. Try again.' : `Signed in as ${session?.email}`}</Text>
      <Button testID="lock-unlock" label={`Unlock with ${kind}`} icon="faceid" color="#0E5E6F" onPress={() => unlock().then((ok) => setFailed(!ok))} style={styles.button} />
      <Button testID="lock-sign-out" label="Sign out" kind="danger" color="#fff" onPress={signOut} style={styles.signOut} />
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFill, zIndex: 20, backgroundColor: '#0E5E6F', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 32 },
  title: { color: '#fff', fontFamily: fonts.display, fontSize: 28, marginTop: 12 },
  subtitle: { color: 'rgba(255,255,255,0.8)', fontSize: 15, marginBottom: 20 },
  button: { alignSelf: 'stretch', backgroundColor: '#fff', borderColor: '#fff' },
  signOut: { alignSelf: 'stretch', borderColor: 'transparent' },
});
