import type { CameraFacing, CameraFeed, CameraScene } from '../../src/runtime/media.ts'

export type FeedChoice = CameraScene | 'image'

/**
 * What each camera sees, set in the panel; the barcode the panel scans; and, as output, what the app's camera is
 * doing. Shared by the panel, `expo-camera` and the system camera.
 */
export type CameraState = {
  back: FeedChoice
  front: FeedChoice
  /** Uploaded images, as JPEG data URLs no larger than 1280px. */
  backImage: string | null
  frontImage: string | null
  /** The barcode the QR scene shows and the panel scans. */
  code: string
  codeType: BarcodeType
  /** A scanning camera looking at the QR scene reads its code by itself, about once a second. */
  autoScan: boolean
  /** The camera the app's preview shows, or null when none is open. */
  preview: CameraFacing | null
  /** Whether the open preview scans barcodes. */
  scanning: boolean
  torch: boolean
  flash: 'off' | 'on' | 'auto'
}

export const BARCODE_TYPES = ['qr', 'ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'code93', 'codabar', 'itf14', 'pdf417', 'aztec', 'datamatrix'] as const

export type BarcodeType = (typeof BARCODE_TYPES)[number]

export const INITIAL_CAMERA: CameraState = {
  back: 'park',
  front: 'selfie',
  backImage: null,
  frontImage: null,
  code: 'https://example.com/menu',
  codeType: 'qr',
  autoScan: true,
  preview: null,
  scanning: false,
  torch: false,
  flash: 'off',
}

/** What a camera sees. An image feed with no image is the black of a covered lens. */
export function feedOf(state: CameraState, facing: CameraFacing): CameraFeed {
  const choice = state[facing]
  if (choice === 'image') {
    const image = facing === 'back' ? state.backImage : state.frontImage
    return image === null ? { scene: 'dark' } : { image }
  }
  return choice === 'qr' ? { scene: 'qr', code: state.code } : { scene: choice }
}

export function feedsOf(state: CameraState): Record<CameraFacing, CameraFeed> {
  return { back: feedOf(state, 'back'), front: feedOf(state, 'front') }
}

/** A barcode as the panel or CLI scans it. */
export type Scan = { data: string; type: string }
