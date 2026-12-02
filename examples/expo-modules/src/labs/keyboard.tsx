import { useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardStickyView } from 'react-native-keyboard-controller';

import { useTheme } from '@/hooks/use-theme';

import { Lab, LabButton } from './Lab';

const EVENTS = ['keyboardWillShow', 'keyboardDidShow', 'keyboardWillHide', 'keyboardDidHide'] as const;

export default function KeyboardLab() {
  const theme = useTheme();
  const [events, setEvents] = useState<string[]>([]);
  const [chat, setChat] = useState(false);
  const number = useRef<TextInput>(null);

  useEffect(() => {
    const subscriptions = EVENTS.map((name) =>
      Keyboard.addListener(name, (event) =>
        setEvents((list) => [...list.slice(-3), `${name.replace('keyboard', '')} ${Math.round(event.endCoordinates.height)}`]),
      ),
    );
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);

  const field = [styles.field, { color: theme.text, backgroundColor: theme.background, borderColor: theme.backgroundSelected }];
  return (
    <Lab id="keyboard" title="Keyboard">
      {(log) => (
        <View style={styles.column}>
          <TextInput testID="keyboard-text" placeholder="Text" placeholderTextColor={theme.textSecondary} style={field} />
          <TextInput
            testID="keyboard-email"
            placeholder="Email"
            placeholderTextColor={theme.textSecondary}
            keyboardType="email-address"
            returnKeyType="next"
            autoCapitalize="none"
            autoCorrect={false}
            submitBehavior="submit"
            onSubmitEditing={() => number.current?.focus()}
            style={field}
          />
          <TextInput ref={number} testID="keyboard-number" placeholder="Number" placeholderTextColor={theme.textSecondary} keyboardType="number-pad" style={field} />
          <TextInput testID="keyboard-multiline" placeholder="Multiline" placeholderTextColor={theme.textSecondary} multiline style={[field, styles.multiline]} />
          <Text testID="keyboard-events" style={[styles.events, { color: theme.textSecondary }]}>
            {events.length === 0 ? 'no events' : events.join(' · ')}
          </Text>
          <View style={styles.buttons}>
            <LabButton id="keyboard" label="Chat" onPress={() => setChat(true)} />
            <LabButton id="keyboard" label="Dismiss" onPress={() => Keyboard.dismiss()} />
            <LabButton id="keyboard" label="Metrics" onPress={() => log({ visible: Keyboard.isVisible(), metrics: Keyboard.metrics() ?? null })} />
          </View>
          <Chat visible={chat} onClose={() => setChat(false)} />
        </View>
      )}
    </Lab>
  );
}

/** A screen with its field at the bottom, kept above the keyboard by `KeyboardAvoidingView`. */
function Chat({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const theme = useTheme();
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView testID="keyboard-chat" behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.chat, { backgroundColor: theme.background }]}>
        <Pressable testID="keyboard-chat-close" onPress={onClose} style={styles.close}>
          <Text style={{ color: theme.text, fontSize: 16 }}>Close</Text>
        </Pressable>
        <View style={styles.messages}>
          <Text style={{ color: theme.textSecondary }}>KeyboardAvoidingView</Text>
        </View>
        <KeyboardStickyView offset={{ closed: 0, opened: 0 }} style={styles.sticky}>
          <Text testID="keyboard-sticky" style={{ color: theme.textSecondary, fontSize: 12 }}>
            KeyboardStickyView
          </Text>
        </KeyboardStickyView>
        <TextInput
          testID="keyboard-chat-field"
          placeholder="Message"
          placeholderTextColor={theme.textSecondary}
          returnKeyType="send"
          style={[styles.field, styles.chatField, { color: theme.text, borderColor: theme.backgroundSelected }]}
        />
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  column: { flex: 1, gap: 8 },
  field: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15 },
  multiline: { minHeight: 64, textAlignVertical: 'top' },
  events: { fontSize: 12, fontFamily: 'monospace' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chat: { flex: 1, paddingTop: 60, paddingBottom: 34 },
  close: { alignSelf: 'flex-start', padding: 16 },
  messages: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sticky: { position: 'absolute', right: 16, bottom: 90 },
  chatField: { marginHorizontal: 12 },
});
