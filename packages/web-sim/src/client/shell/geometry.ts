import type { Device, Orientation } from '../../devices/types.ts'

export type Rect = { x: number; y: number; width: number; height: number }

export type Side = 'left' | 'right' | 'top' | 'bottom'

export type FrameButton = { side: Side; offset: number; length: number }

/**
 * Where everything sits in the drawn device, in points from the frame's top left. Landscape is the device turned
 * a quarter to the left, as iOS and Android turn it: the top of the screen, with its cutout, goes to the left.
 */
export type FrameLayout = {
  frame: { width: number; height: number; radius: number }
  screen: Rect & { radius: number }
  buttons: FrameButton[]
  /** The home button's centre and size, on devices with one. */
  homeButton: { x: number; y: number; size: number } | null
}

/** Side buttons in portrait: offsets and lengths along the side, from the top, as fractions of the frame's height. */
const BUTTONS: Record<Device['platform'], { side: 'left' | 'right'; offset: number; length: number }[]> = {
  ios: [
    { side: 'left', offset: 0.165, length: 0.035 },
    { side: 'left', offset: 0.235, length: 0.07 },
    { side: 'left', offset: 0.32, length: 0.07 },
    { side: 'right', offset: 0.26, length: 0.11 },
  ],
  android: [
    { side: 'right', offset: 0.2, length: 0.07 },
    { side: 'right', offset: 0.31, length: 0.13 },
  ],
}

export function screenSize(device: Device, orientation: Orientation): { width: number; height: number } {
  const { width, height } = device.screen
  return orientation === 'portrait' ? { width, height } : { width: height, height: width }
}

export function frameLayout(device: Device, orientation: Orientation): FrameLayout {
  const { bezel, chin = 0 } = device.frame
  const portraitWidth = device.screen.width + bezel * 2
  const portraitHeight = device.screen.height + bezel * 2 + chin * 2
  const radius = device.cornerRadius > 0 ? device.cornerRadius + bezel : 56
  const portraitButtons = BUTTONS[device.platform].map((button) => ({
    side: button.side as Side,
    offset: button.offset * portraitHeight,
    length: button.length * portraitHeight,
  }))
  const homeButtonSize = chin > 0 ? Math.min(chin * 0.62, 64) : 0

  if (orientation === 'portrait') {
    return {
      frame: { width: portraitWidth, height: portraitHeight, radius },
      screen: { x: bezel, y: bezel + chin, ...device.screen, radius: device.cornerRadius },
      buttons: portraitButtons,
      homeButton: chin > 0 ? { x: portraitWidth / 2, y: portraitHeight - chin / 2 - bezel / 2, size: homeButtonSize } : null,
    }
  }
  // Turned left: the portrait left side becomes the bottom, the right side the top, and a point that was `y` from
  // the top is now `y` from the left.
  return {
    frame: { width: portraitHeight, height: portraitWidth, radius },
    screen: { x: bezel + chin, y: bezel, width: device.screen.height, height: device.screen.width, radius: device.cornerRadius },
    buttons: portraitButtons.map((button) => ({ ...button, side: button.side === 'left' ? 'bottom' : 'top' })),
    homeButton: chin > 0 ? { x: portraitHeight - chin / 2 - bezel / 2, y: portraitWidth / 2, size: homeButtonSize } : null,
  }
}
