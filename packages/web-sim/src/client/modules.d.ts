declare module 'react-native-web'
declare module 'expo-router' {
  export const ExpoRoot: React.ComponentType<{ context: unknown }>
}

declare module 'react-native-web/dist/exports/StyleSheet/compiler/hash' {
  export default function hash(text: string): string
}
