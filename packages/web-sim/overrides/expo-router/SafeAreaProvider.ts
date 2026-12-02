/**
 * expo-router's web build provides zero insets, so a server-rendered page hydrates without measuring. In the
 * simulator the app is on a phone, so it gets the library's provider, as on native, which the
 * react-native-safe-area-context override feeds the device's insets.
 */
export { SafeAreaProvider } from 'react-native-safe-area-context'
