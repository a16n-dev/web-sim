import * as Battery from 'expo-battery';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as LocalAuthentication from 'expo-local-authentication';
import { getCalendars, getLocales } from 'expo-localization';
import { useNetworkState } from 'expo-network';
import { router } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as StoreReview from 'expo-store-review';
import { useEffect, useState } from 'react';
import { Alert, Appearance, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card, Row, SectionHeader, Title } from '@/components/ui';
import { useFeedback } from '@/lib/feedback';
import { useSession } from '@/lib/session';
import { fonts, useTheme } from '@/lib/theme';

const BATTERY_STATE: Record<Battery.BatteryState, string> = {
  [Battery.BatteryState.UNKNOWN]: 'unknown',
  [Battery.BatteryState.UNPLUGGED]: 'on battery',
  [Battery.BatteryState.CHARGING]: 'charging',
  [Battery.BatteryState.FULL]: 'full',
  [Battery.BatteryState.NOT_CHARGING]: 'not charging',
};

/**
 * The traveller's profile and settings. The "This phone" rows read live from the simulator's plugins (battery,
 * network, device catalogue, locale); the settings drive the appearance, rotation lock, haptics and the biometric lock.
 */
export default function Profile() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const feedback = useFeedback();
  const { session, settings, update, signOut } = useSession();
  const network = useNetworkState();
  const battery = Battery.usePowerState();
  const [appearance, setAppearance] = useState<'system' | 'light' | 'dark'>('system');
  const [portraitLock, setPortraitLock] = useState(false);
  const locale = getLocales()[0];
  const calendar = getCalendars()[0];

  useEffect(() => {
    ScreenOrientation.getOrientationLockAsync().then((lock) => setPortraitLock(lock === ScreenOrientation.OrientationLock.PORTRAIT_UP));
  }, []);

  const chooseAppearance = (value: typeof appearance) => {
    setAppearance(value);
    Appearance.setColorScheme(value === 'system' ? 'unspecified' : value);
    feedback.tap();
  };

  const togglePortrait = async (value: boolean) => {
    await ScreenOrientation.lockAsync(value ? ScreenOrientation.OrientationLock.PORTRAIT_UP : ScreenOrientation.OrientationLock.DEFAULT);
    setPortraitLock(value);
  };

  const toggleBiometrics = async (value: boolean) => {
    if (!value) return update({ biometricLock: false });
    const [hardware, enrolled] = await Promise.all([LocalAuthentication.hasHardwareAsync(), LocalAuthentication.isEnrolledAsync()]);
    if (!hardware || !enrolled) {
      Alert.alert('Set up Face ID first', Platform.OS === 'ios' ? 'Add a face in Settings › Face ID & Passcode.' : 'Add a fingerprint in Settings › Security.');
      return;
    }
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Turn on app lock' });
    if (result.success) {
      update({ biometricLock: true });
      feedback.success('Wayfarer will lock when it launches');
    }
  };

  const rate = async () => {
    if (await StoreReview.hasAction()) StoreReview.requestReview();
    else feedback.info('Reviews aren’t available here');
  };

  const confirmSignOut = () =>
    Alert.alert('Sign out?', 'Your saved passes will be removed from this phone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: signOut },
    ]);

  const level = battery.batteryLevel >= 0 ? `${Math.round(battery.batteryLevel * 100)}%` : '–';
  const connection = !network.isConnected ? 'offline' : `${network.type?.toLowerCase()}${network.isInternetReachable === false ? ', no internet' : ''}`;
  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={{ paddingTop: insets.top + 12, paddingLeft: insets.left + 16, paddingRight: insets.right + 16, paddingBottom: insets.bottom + 100 }}>
      <Title>Profile</Title>
      <Card style={styles.user}>
        <View style={[styles.avatar, { backgroundColor: theme.tint }]}>
          <Text style={styles.initials}>{session?.name.split(' ').map((part) => part[0]).join('').slice(0, 2)}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text testID="profile-name" style={[styles.name, { color: theme.text }]}>
            {session?.name}
          </Text>
          <Text style={{ color: theme.muted }}>{session?.email}</Text>
        </View>
      </Card>

      <SectionHeader>Settings</SectionHeader>
      <View style={[styles.segments, { backgroundColor: theme.card, borderColor: theme.border }]}>
        {(['system', 'light', 'dark'] as const).map((value) => (
          <Pressable key={value} testID={`profile-appearance-${value}`} onPress={() => chooseAppearance(value)} style={[styles.segment, appearance === value && { backgroundColor: theme.tint }]}>
            <Text style={{ color: appearance === value ? theme.tintText : theme.text, fontWeight: '600', textTransform: 'capitalize' }}>{value}</Text>
          </Pressable>
        ))}
      </View>
      <Card>
        <Row testID="profile-haptics" icon="hand.tap" label="Haptics" toggle={{ value: settings.haptics, onChange: (value) => update({ haptics: value }) }} />
        <Row testID="profile-reminders" icon="bell" label="Trip reminders" toggle={{ value: settings.tripReminders, onChange: (value) => update({ tripReminders: value }) }} tint={theme.accent} />
        <Row testID="profile-lock" icon={Platform.OS === 'ios' ? 'faceid' : 'touchid'} label={Platform.OS === 'ios' ? 'Lock with Face ID' : 'Lock with fingerprint'} toggle={{ value: settings.biometricLock, onChange: toggleBiometrics }} tint="#2E8B57" />
        <Row testID="profile-portrait" icon="lock.rotation" label="Lock to portrait" toggle={{ value: portraitLock, onChange: togglePortrait }} tint="#5B5BD6" last />
      </Card>

      <SectionHeader>This phone</SectionHeader>
      <Card>
        <Row testID="profile-device" icon="iphone" label="Device" value={`${Device.modelName ?? 'Unknown'} · ${Device.osName} ${Device.osVersion}`} tint="#5E6A71" />
        <Row testID="profile-battery" icon="battery.75" label="Battery" value={`${level}, ${BATTERY_STATE[battery.batteryState]}${battery.lowPowerMode ? ', Low Power' : ''}`} tint="#2E8B57" />
        <Row testID="profile-network" icon="wifi" label="Network" value={connection} tint="#0A84FF" />
        <Row testID="profile-locale" icon="globe" label="Region" value={`${locale?.languageTag ?? '–'} · ${calendar?.timeZone ?? '–'}`} tint="#E07A3F" last />
      </Card>

      <SectionHeader>Wayfarer</SectionHeader>
      <Card>
        <Row testID="profile-support" icon="bubble.left.and.bubble.right" label="Chat with support" onPress={() => router.push('/support')} />
        <Row testID="profile-rate" icon="star" label="Rate Wayfarer" onPress={rate} tint="#F5A623" />
        <Row icon="info.circle" label="Version" value={`${Constants.expoConfig?.version} (${Platform.OS === 'ios' ? Constants.expoConfig?.ios?.buildNumber : Constants.expoConfig?.android?.versionCode})`} tint="#5E6A71" last />
      </Card>

      <Pressable testID="profile-sign-out" onPress={confirmSignOut} style={styles.signOut}>
        <Text style={{ color: theme.danger, fontWeight: '600', fontSize: 16 }}>Sign out</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  user: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, marginTop: 16 },
  avatar: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  initials: { color: '#fff', fontSize: 22, fontWeight: '700' },
  name: { fontFamily: fonts.heading, fontSize: 22 },
  segments: { flexDirection: 'row', padding: 3, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, marginBottom: 10 },
  segment: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 9 },
  signOut: { alignItems: 'center', padding: 20, marginTop: 12 },
});
