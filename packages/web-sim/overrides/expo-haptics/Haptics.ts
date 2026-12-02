import { haptic, type HapticKind } from 'web-sim/runtime'

export const NotificationFeedbackType = {
  Success: 'success',
  Warning: 'warning',
  Error: 'error',
} as const
export type NotificationFeedbackType = (typeof NotificationFeedbackType)[keyof typeof NotificationFeedbackType]

export const ImpactFeedbackStyle = {
  Light: 'light',
  Medium: 'medium',
  Heavy: 'heavy',
  Soft: 'soft',
  Rigid: 'rigid',
} as const
export type ImpactFeedbackStyle = (typeof ImpactFeedbackStyle)[keyof typeof ImpactFeedbackStyle]

export const AndroidHaptics = {
  Confirm: 'confirm',
  Reject: 'reject',
  Gesture_Start: 'gesture-start',
  Gesture_End: 'gesture-end',
  Toggle_On: 'toggle-on',
  Toggle_Off: 'toggle-off',
  Clock_Tick: 'clock-tick',
  Context_Click: 'context-click',
  Drag_Start: 'drag-start',
  Keyboard_Tap: 'keyboard-tap',
  Keyboard_Press: 'keyboard-press',
  Keyboard_Release: 'keyboard-release',
  Long_Press: 'long-press',
  Virtual_Key: 'virtual-key',
  Virtual_Key_Release: 'virtual-key-release',
  No_Haptics: 'no-haptics',
  Segment_Tick: 'segment-tick',
  Segment_Frequent_Tick: 'segment-frequent-tick',
  Text_Handle_Move: 'text-handle-move',
} as const
export type AndroidHaptics = (typeof AndroidHaptics)[keyof typeof AndroidHaptics]

/** Android's named haptics, as the nearest of the kinds the event log names. */
const ANDROID_KINDS: Partial<Record<AndroidHaptics, HapticKind>> = {
  [AndroidHaptics.Confirm]: 'success',
  [AndroidHaptics.Reject]: 'error',
  [AndroidHaptics.Long_Press]: 'heavy',
  [AndroidHaptics.Toggle_On]: 'medium',
  [AndroidHaptics.Toggle_Off]: 'medium',
}

export async function notificationAsync(type: NotificationFeedbackType = NotificationFeedbackType.Success) {
  haptic(type, { method: 'notification' })
}

export async function impactAsync(style: ImpactFeedbackStyle = ImpactFeedbackStyle.Medium) {
  haptic(style, { method: 'impact' })
}

export async function selectionAsync() {
  haptic('selection', { method: 'selection' })
}

export async function performAndroidHapticsAsync(type: AndroidHaptics) {
  if (type !== AndroidHaptics.No_Haptics) {
    haptic(ANDROID_KINDS[type] ?? 'light', { method: 'android', type })
  }
}
