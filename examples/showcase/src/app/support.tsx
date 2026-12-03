import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAvoidingView, useKeyboardState } from 'react-native-keyboard-controller';
import Animated, { FadeInUp, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFeedback } from '@/lib/feedback';
import { useTheme } from '@/lib/theme';

type Message = { id: string; from: 'me' | 'host'; text: string };

const REPLIES = [
  'Happy to help! Which trip is this about?',
  'Got it. I’ve added a note to your booking.',
  'Your gate can change up to 40 minutes before boarding, so keep notifications on.',
  'Anything else I can do?',
];

/**
 * A support chat: an inverted list, a composer that rides on top of the keyboard (keyboard-controller's
 * KeyboardAvoidingView), and a host who "types" (a Reanimated loop) before each reply.
 */
export default function Support() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const feedback = useFeedback();
  const [messages, setMessages] = useState<Message[]>([{ id: '0', from: 'host', text: 'Hi, I’m Sam from Wayfarer. How can I help?' }]);
  const [draft, setDraft] = useState('');
  const [typing, setTyping] = useState(false);
  const replies = useRef(0);
  // The home indicator's inset only matters while the keyboard is down; up, the composer sits on the keyboard.
  const keyboardShown = useKeyboardState((state) => state.isVisible);

  const send = () => {
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    feedback.tap();
    setMessages((current) => [{ id: String(Date.now()), from: 'me', text }, ...current]);
    setTyping(true);
    setTimeout(() => {
      setTyping(false);
      setMessages((current) => [{ id: `${Date.now()}-host`, from: 'host', text: REPLIES[replies.current++ % REPLIES.length] }, ...current]);
    }, 1600);
  };

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={0} style={{ flex: 1, backgroundColor: theme.background }}>
      <FlatList
        testID="support-list"
        inverted
        data={messages}
        keyExtractor={(item) => item.id}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingVertical: 16, paddingLeft: insets.left + 16, paddingRight: insets.right + 16, gap: 8 }}
        ListHeaderComponent={typing ? <Typing /> : undefined}
        renderItem={({ item }) => (
          <Animated.View entering={FadeInUp.duration(200)} style={[styles.bubble, item.from === 'me' ? [styles.mine, { backgroundColor: theme.tint }] : [styles.theirs, { backgroundColor: theme.card }]]}>
            <Text style={{ color: item.from === 'me' ? theme.tintText : theme.text, fontSize: 16 }}>{item.text}</Text>
          </Animated.View>
        )}
      />
      <View style={[styles.composer, { paddingLeft: insets.left + 12, paddingRight: insets.right + 12, paddingBottom: keyboardShown ? 8 : Math.max(insets.bottom, 8), borderColor: theme.border, backgroundColor: theme.background }]}>
        <TextInput
          testID="support-field"
          value={draft}
          onChangeText={setDraft}
          placeholder="Message"
          placeholderTextColor={theme.muted}
          multiline
          style={[styles.field, { color: theme.text, backgroundColor: theme.card, borderColor: theme.border }]}
        />
        <Pressable testID="support-send" onPress={send} disabled={!draft.trim()} style={[styles.send, { backgroundColor: draft.trim() ? theme.tint : theme.border }]} accessibilityLabel="Send">
          <SymbolView name="arrow.up" size={18} tintColor="#fff" weight="bold" />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

function Typing() {
  const theme = useTheme();
  return (
    <View testID="support-typing" style={[styles.bubble, styles.theirs, styles.typing, { backgroundColor: theme.card }]}>
      {[0, 1, 2].map((index) => (
        <Dot key={index} delay={index * 150} color={theme.muted} />
      ))}
    </View>
  );
}

function Dot({ delay, color }: { delay: number; color: string }) {
  const lift = useSharedValue(0);
  useEffect(() => {
    lift.value = withDelay(delay, withRepeat(withSequence(withTiming(-4, { duration: 250 }), withTiming(0, { duration: 250 })), -1));
  }, []);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: lift.value }] }));
  return <Animated.View style={[styles.dot, { backgroundColor: color }, style]} />;
}

const styles = StyleSheet.create({
  bubble: { maxWidth: '80%', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18 },
  mine: { alignSelf: 'flex-end', borderBottomRightRadius: 6 },
  theirs: { alignSelf: 'flex-start', borderBottomLeftRadius: 6 },
  typing: { flexDirection: 'row', gap: 4, paddingVertical: 14 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
  field: { flex: 1, minHeight: 40, maxHeight: 120, borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, paddingTop: 9, paddingBottom: 9, fontSize: 16 },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
