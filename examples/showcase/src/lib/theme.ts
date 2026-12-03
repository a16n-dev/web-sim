import { Platform, useColorScheme } from 'react-native';

const palette = {
  light: {
    text: '#14181B',
    muted: '#5E6A71',
    background: '#F4F1EA',
    card: '#FFFFFF',
    border: '#E2DDD2',
    tint: '#0E5E6F',
    tintText: '#FFFFFF',
    accent: '#E07A3F',
    danger: '#C8372D',
    success: '#2E8B57',
  },
  dark: {
    text: '#F2EFE8',
    muted: '#9BA6AC',
    background: '#0F1416',
    card: '#1A2124',
    border: '#2A3337',
    tint: '#4FB3C4',
    tintText: '#0F1416',
    accent: '#F0955E',
    danger: '#FF6B5E',
    success: '#5CC98A',
  },
};

export type Theme = typeof palette.light & { dark: boolean };

export function useTheme(): Theme {
  const scheme = useColorScheme();
  const dark = scheme === 'dark';
  return { ...palette[dark ? 'dark' : 'light'], dark };
}

/**
 * The display face is embedded by expo-font's config plugin, so each platform names it its own way: iOS by the
 * PostScript name inside the file, Android by the file's name.
 */
export const fonts = {
  display: Platform.select({ ios: 'Fraunces-ExtraBold', android: 'Fraunces_800ExtraBold', default: 'Fraunces' }),
  heading: Platform.select({ ios: 'Fraunces-SemiBold', android: 'Fraunces_600SemiBold', default: 'Fraunces' }),
};
