import { LinearGradient } from 'expo-linear-gradient';
import { useRef, useState, type ComponentRef } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView, KeyboardToolbar } from 'react-native-keyboard-controller';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui';
import { useFeedback } from '@/lib/feedback';
import { useSession } from '@/lib/session';
import { fonts, useTheme } from '@/lib/theme';

/**
 * Sign in: an email field (email keyboard, no autocorrect), a password field (secure entry, `go` return key), the
 * keyboard's toolbar to move between them, and a scroll view that keeps the focused field above the keyboard.
 */
export default function SignIn() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { signIn } = useSession();
  const feedback = useFeedback();
  const password = useRef<ComponentRef<typeof TextInput>>(null);
  const [email, setEmail] = useState('');
  const [secret, setSecret] = useState('');
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setError('Enter the email you signed up with.');
      feedback.error('Check your email address');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signIn(email.trim(), secret, remember);
      feedback.success('Welcome back');
    } catch (caught) {
      setError((caught as Error).message);
      feedback.error('Sign in failed');
    } finally {
      setBusy(false);
    }
  };

  const field = [styles.field, { color: theme.text, backgroundColor: theme.card, borderColor: theme.border }];
  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 24 }}>
        <LinearGradient colors={['#0E5E6F', '#1C8A8F', '#E07A3F']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.hero, { paddingTop: insets.top + 48 }]}>
          <Animated.Text entering={FadeInDown.duration(500)} style={styles.brand}>
            Wayfarer
          </Animated.Text>
          <Animated.Text entering={FadeInDown.delay(120).duration(500)} style={styles.tagline}>
            Every trip, boarding pass and plan in your pocket.
          </Animated.Text>
        </LinearGradient>
        <Animated.View entering={FadeInDown.delay(200).duration(500)} style={styles.form}>
          <Text style={[styles.label, { color: theme.muted }]}>Email</Text>
          <TextInput
            testID="sign-in-email"
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor={theme.muted}
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => password.current?.focus()}
            style={field}
          />
          <Text style={[styles.label, { color: theme.muted }]}>Password</Text>
          <TextInput
            ref={password}
            testID="sign-in-password"
            value={secret}
            onChangeText={setSecret}
            placeholder="At least 6 characters"
            placeholderTextColor={theme.muted}
            secureTextEntry
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submit}
            style={field}
          />
          {error && (
            <Text testID="sign-in-error" style={[styles.error, { color: theme.danger }]}>
              {error}
            </Text>
          )}
          <View style={styles.remember}>
            <Text style={{ color: theme.text, fontSize: 15 }}>Keep me signed in</Text>
            <Switch testID="sign-in-remember" value={remember} onValueChange={setRemember} trackColor={{ true: theme.tint, false: theme.border }} />
          </View>
          <Button testID="sign-in-submit" label="Sign in" onPress={submit} loading={busy} />
          <Pressable
            testID="sign-in-forgot"
            onPress={() =>
              Platform.OS === 'ios'
                ? Alert.prompt('Reset password', 'We’ll email you a link.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Send', onPress: (value) => feedback.success(`Link sent to ${value}`) }], 'plain-text', email, 'email-address')
                : Alert.alert('Reset password', `We’ll email a link to ${email || 'your address'}.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Send', onPress: () => feedback.success('Link sent') }])
            }
            style={styles.forgot}>
            <Text style={{ color: theme.tint, fontWeight: '600' }}>Forgot password?</Text>
          </Pressable>
          <Text style={[styles.hint, { color: theme.muted }]}>Any email and a password of 6+ characters signs in. A shorter one shows the error state.</Text>
        </Animated.View>
      </KeyboardAwareScrollView>
      <KeyboardToolbar />
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: 28, paddingBottom: 48, borderBottomLeftRadius: 32, borderBottomRightRadius: 32 },
  brand: { color: '#fff', fontFamily: fonts.display, fontSize: 52, letterSpacing: -1 },
  tagline: { color: 'rgba(255,255,255,0.88)', fontSize: 17, marginTop: 8, lineHeight: 23 },
  form: { padding: 24, gap: 6 },
  label: { fontSize: 13, fontWeight: '600', marginTop: 12, marginLeft: 4 },
  field: { height: 52, borderRadius: 14, borderWidth: 1, paddingHorizontal: 16, fontSize: 17 },
  error: { marginTop: 8, marginLeft: 4, fontSize: 14 },
  remember: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 16, marginHorizontal: 4 },
  forgot: { alignSelf: 'center', padding: 12 },
  hint: { fontSize: 12, textAlign: 'center', marginTop: 8 },
});
