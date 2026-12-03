import { toast } from '@backpackapp-io/react-native-toast';
import * as Haptics from 'expo-haptics';

import { useSession } from './session';

/** Toasts with the haptic a native app would play alongside, unless the traveller turned haptics off. */
export function useFeedback() {
  const { settings } = useSession();
  return {
    tap() {
      if (settings.haptics) Haptics.selectionAsync();
    },
    impact(style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Medium) {
      if (settings.haptics) Haptics.impactAsync(style);
    },
    success(message: string) {
      if (settings.haptics) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toast.success(message);
    },
    error(message: string) {
      if (settings.haptics) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      toast.error(message);
    },
    info(message: string) {
      toast(message);
    },
  };
}
