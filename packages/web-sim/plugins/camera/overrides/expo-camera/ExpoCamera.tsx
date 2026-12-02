import { CodedError } from 'expo'
import { type Ref, useEffect, useImperativeHandle, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { StyleSheet, View } from 'react-native'
// @ts-expect-error react-native-web's element factory has no types.
import createElement from 'react-native-web/dist/exports/createElement'
import { capturePhoto, dataUrlInfo, drawCameraFrame, getHost, getState, plugin, subscribe } from 'web-sim/runtime'
import { type CameraState, feedOf, INITIAL_CAMERA, type Scan } from '../../state.ts'

type Facing = 'front' | 'back'

type PictureOptions = {
  quality?: number
  base64?: boolean
  exif?: boolean
  additionalExif?: Record<string, unknown>
  id?: number
  onPictureSaved?: (picture: unknown) => void
}

type BarcodeEvent = {
  type: string
  data: string
  raw: string
  cornerPoints: { x: number; y: number }[]
  bounds: { origin: { x: number; y: number }; size: { width: number; height: number } }
}

type Props = {
  facing?: Facing
  zoom?: number
  mirror?: boolean
  animateShutter?: boolean
  active?: boolean
  enableTorch?: boolean
  flashMode?: 'off' | 'on' | 'auto'
  barcodeScannerEnabled?: boolean
  barcodeScannerSettings?: { barcodeTypes?: string[] }
  onBarcodeScanned?: (event: { nativeEvent: BarcodeEvent }) => void
  pointerEvents?: string
  style?: unknown
  children?: unknown
  ref?: Ref<unknown>
  onCameraReady?: () => void
  onPictureSaved?: (event: { nativeEvent: { data: unknown; id: number } }) => void
}

const PICTURE_SIZES = ['640x480', '1280x720', '1920x1080', '3024x4032']

const Canvas = (props: Record<string, unknown>) => createElement('canvas', props)

const camera = () => plugin<CameraState>('camera', INITIAL_CAMERA)

/**
 * A barcode in the middle of the preview, in the module's event shape. The corner points come in each platform's
 * order: iOS from the bottom left, Android from the top left.
 */
function barcodeEvent(scan: Scan, width: number, height: number): BarcodeEvent {
  const size = Math.min(width, height) * 0.4
  const x = (width - size) / 2
  const y = (height - size) / 2
  const [tl, tr, br, bl] = [
    { x, y },
    { x: x + size, y },
    { x: x + size, y: y + size },
    { x, y: y + size },
  ]
  return {
    type: scan.type,
    data: scan.data,
    raw: scan.data,
    cornerPoints: getState().device.platform === 'ios' ? [bl, br, tl, tr] : [tl, tr, br, bl],
    bounds: { origin: { x, y }, size: { width: size, height: size } },
  }
}

/**
 * The camera preview on the simulated phone: the camera panel's feed in place of `getUserMedia`, black until the
 * camera permission is granted, as the device shows it. Pictures are the current frame. The torch, flash and
 * scanner the app sets show in the panel; barcodes the panel scans reach `onBarcodeScanned`.
 */
export default function ExponentCamera({ facing = 'back', zoom = 0, mirror = false, animateShutter = true, active = true, ref, ...props }: Props) {
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const [paused, setPaused] = useState(false)
  const [shutter, setShutter] = useState(0)
  const granted = useSyncExternalStore(subscribe, () => getHost().getPermission('camera') === 'granted')
  const running = granted && active && !paused
  const state = camera().use()
  const image = facing === 'back' ? state.backImage : state.frontImage
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const feed = useMemo(() => feedOf(state, facing), [state[facing], image, state.code, facing])
  const torch = running && (props.enableTorch ?? false)
  const scanning = running && (props.barcodeScannerEnabled ?? false)
  const scanned = useRef(props.onBarcodeScanned)
  scanned.current = props.onBarcodeScanned
  const barcodeTypes = props.barcodeScannerSettings?.barcodeTypes

  // What the app's camera is doing, for the panel. Cleared when the preview goes, or the app's page with it.
  useEffect(() => {
    camera().set({ preview: running ? facing : null, scanning, torch, flash: props.flashMode ?? 'off' })
  }, [running, facing, scanning, torch, props.flashMode])
  useEffect(() => {
    const clear = () => camera().set({ preview: null, scanning: false, torch: false })
    window.addEventListener('pagehide', clear)
    return () => {
      window.removeEventListener('pagehide', clear)
      clear()
    }
  }, [])

  // Barcodes: the panel's scans, and the QR scene's code while it is in view.
  useEffect(() => {
    if (!scanning) {
      return
    }
    const report = (scan: Scan): boolean => {
      if (barcodeTypes !== undefined && barcodeTypes.length > 0 && !barcodeTypes.includes(scan.type)) {
        return false
      }
      const element = canvas.current
      scanned.current?.({ nativeEvent: barcodeEvent(scan, element?.clientWidth ?? 0, element?.clientHeight ?? 0) })
      return true
    }
    const off = camera().on('scan', (payload) => {
      if (report(payload as Scan)) {
        camera().emit('scanned', payload)
      }
    })
    const timer = setInterval(() => {
      const current = camera().get()
      if (current.autoScan && current[facing] === 'qr') {
        report({ data: current.code, type: current.codeType })
      }
    }, 1000)
    return () => {
      off()
      clearInterval(timer)
    }
  }, [scanning, facing, barcodeTypes?.join(',')])

  const { onCameraReady } = props
  useEffect(() => {
    if (granted) {
      onCameraReady?.()
    }
    // Ready once the camera starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [granted])

  useEffect(() => {
    const element = canvas.current
    if (element === null) {
      return
    }
    if (!granted) {
      const ctx = element.getContext('2d')!
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, element.width, element.height)
      return
    }
    if (!running) {
      return
    }
    let frame = 0
    const draw = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      const width = Math.round(element.clientWidth * ratio)
      const height = Math.round(element.clientHeight * ratio)
      if (width > 0 && height > 0) {
        if (element.width !== width || element.height !== height) {
          element.width = width
          element.height = height
        }
        drawCameraFrame(element.getContext('2d')!, width, height, performance.now() / 1000, feed, { zoom, torch })
      }
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [granted, running, feed, zoom, torch])

  useImperativeHandle(
    ref,
    () => ({
      async getAvailablePictureSizes() {
        return PICTURE_SIZES
      },
      async takePicture(options: PictureOptions = {}) {
        if (!granted) {
          throw new CodedError('ERR_CAMERA_NOT_READY', 'Camera is not ready yet. Wait for `onCameraReady` callback.')
        }
        if (animateShutter) {
          setShutter((count) => count + 1)
        }
        const { device, orientation } = getState()
        const photo = capturePhoto({ facing, feed: feedOf(camera().get(), facing), orientation, mirror, quality: options.quality ?? 1, zoom, torch })
        const picture = {
          uri: photo.uri,
          width: photo.width,
          height: photo.height,
          format: 'jpg',
          ...(options.base64 && { base64: dataUrlInfo(photo.uri).base64 }),
          ...(options.exif && {
            exif: {
              Make: device.platform === 'ios' ? 'Apple' : 'Google',
              Model: device.label,
              Orientation: 1,
              PixelXDimension: photo.width,
              PixelYDimension: photo.height,
              LensFacing: facing,
              DateTimeOriginal: new Date().toISOString().slice(0, 19).replace('T', ' ').replace(/-/g, ':'),
              ...options.additionalExif,
            },
          }),
        }
        props.onPictureSaved?.({ nativeEvent: { data: picture, id: options.id ?? -1 } })
        return picture
      },
      async resumePreview() {
        setPaused(false)
      },
      async pausePreview() {
        setPaused(true)
      },
      async record() {
        console.warn('Recording is not supported in web-sim.')
        return { uri: '' }
      },
      async stopRecording() {},
      async toggleRecording() {},
      async launchModernScanner() {},
      async getAvailableLenses() {
        return facing === 'back' ? ['Back Camera', 'Back Ultra Wide Camera'] : ['Front Camera']
      },
    }),
    [granted, facing, mirror, zoom, torch, animateShutter, props.onPictureSaved],
  )

  return (
    <View style={[styles.wrapper, props.style as object]}>
      <Canvas
        ref={canvas}
        style={{
          position: 'absolute', top: 0, left: 0,
          width: '100%',
          height: '100%',
          backgroundColor: '#000',
          pointerEvents: props.pointerEvents,
          transform: facing === 'front' ? [{ scaleX: -1 }] : undefined,
        }}
      />
      {shutter > 0 && <Shutter key={shutter} />}
      {props.children as never}
    </View>
  )
}

/** The preview blinks black as a picture is taken. */
function Shutter() {
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), 120)
    return () => clearTimeout(timer)
  }, [])
  return visible ? <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }]} pointerEvents="none" /> : null
}

const styles = StyleSheet.create({
  wrapper: { flex: 1, alignItems: 'stretch', overflow: 'hidden' },
})
