import type { Device } from './types.ts'

/**
 * The built-in devices. Sizes come from each device's screen resolution divided by its pixel ratio; insets are what
 * the OS reports to apps. Projects add their own through `devices` in `web-sim.config.ts`.
 */
export const DEVICES: Device[] = [
  {
    id: 'iphone-17-pro',
    label: 'iPhone 17 Pro',
    platform: 'ios',
    osVersion: '26.0',
    screen: { width: 402, height: 874 },
    pixelRatio: 3,
    cornerRadius: 62,
    cutout: { kind: 'island', width: 125, height: 37, top: 11 },
    insets: {
      portrait: { top: 62, right: 0, bottom: 34, left: 0 },
      landscape: { top: 0, right: 62, bottom: 21, left: 62 },
    },
    statusBarHeight: 62,
    navigation: 'home-indicator',
    frame: { bezel: 14, color: '#2b2b2e' },
  },
  {
    id: 'iphone-17-pro-max',
    label: 'iPhone 17 Pro Max',
    platform: 'ios',
    osVersion: '26.0',
    screen: { width: 440, height: 956 },
    pixelRatio: 3,
    cornerRadius: 62,
    cutout: { kind: 'island', width: 125, height: 37, top: 11 },
    insets: {
      portrait: { top: 62, right: 0, bottom: 34, left: 0 },
      landscape: { top: 0, right: 62, bottom: 21, left: 62 },
    },
    statusBarHeight: 62,
    navigation: 'home-indicator',
    frame: { bezel: 14, color: '#c9c2b8' },
  },
  {
    id: 'iphone-se',
    label: 'iPhone SE',
    platform: 'ios',
    osVersion: '26.0',
    screen: { width: 375, height: 667 },
    pixelRatio: 2,
    cornerRadius: 0,
    cutout: { kind: 'none' },
    insets: {
      portrait: { top: 20, right: 0, bottom: 0, left: 0 },
      landscape: { top: 0, right: 0, bottom: 0, left: 0 },
    },
    statusBarHeight: 20,
    navigation: 'home-button',
    frame: { bezel: 16, color: '#1d1d1f', chin: 100 },
  },
  {
    id: 'pixel-9',
    label: 'Pixel 9',
    platform: 'android',
    osVersion: '35',
    screen: { width: 412, height: 923 },
    pixelRatio: 2.625,
    cornerRadius: 46,
    cutout: { kind: 'punch-hole', diameter: 26, top: 14 },
    insets: {
      portrait: { top: 52, right: 0, bottom: 24, left: 0 },
      landscape: { top: 0, right: 0, bottom: 24, left: 52 },
    },
    statusBarHeight: 52,
    navigation: 'gesture',
    frame: { bezel: 12, color: '#3a3d40' },
  },
  {
    id: 'pixel-9-buttons',
    label: 'Pixel 9 (3-button)',
    platform: 'android',
    osVersion: '35',
    screen: { width: 412, height: 923 },
    pixelRatio: 2.625,
    cornerRadius: 46,
    cutout: { kind: 'punch-hole', diameter: 26, top: 14 },
    insets: {
      portrait: { top: 52, right: 0, bottom: 48, left: 0 },
      landscape: { top: 0, right: 48, bottom: 0, left: 52 },
    },
    statusBarHeight: 52,
    navigation: 'three-button',
    frame: { bezel: 12, color: '#3a3d40' },
  },
  {
    id: 'galaxy-s25',
    label: 'Galaxy S25',
    platform: 'android',
    osVersion: '35',
    screen: { width: 360, height: 780 },
    pixelRatio: 3,
    cornerRadius: 40,
    cutout: { kind: 'punch-hole', diameter: 22, top: 12 },
    insets: {
      portrait: { top: 44, right: 0, bottom: 24, left: 0 },
      landscape: { top: 0, right: 0, bottom: 24, left: 44 },
    },
    statusBarHeight: 44,
    navigation: 'gesture',
    frame: { bezel: 10, color: '#22252a' },
  },
]

export const DEFAULT_DEVICE_ID = 'iphone-17-pro'
