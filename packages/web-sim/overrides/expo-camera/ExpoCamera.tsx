import { CodedError } from 'expo'
import { type Ref, useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore } from 'react'
import { StyleSheet, View } from 'react-native'
// @ts-expect-error react-native-web's element factory has no types.
import createElement from 'react-native-web/dist/exports/createElement'
import { capturePhoto, dataUrlInfo, drawCameraFrame, getHost, getState, subscribe } from 'web-sim/runtime'

type Facing = 'front' | 'back'

type PictureOptions = {
  quality?: number
  base64?: boolean
  exif?: boolean
  additionalExif?: Record<string, unknown>
  id?: number
  onPictureSaved?: (picture: unknown) => void
}

type Props = {
  facing?: Facing
  zoom?: number
  mirror?: boolean
  animateShutter?: boolean
  active?: boolean
  pointerEvents?: string
  style?: unknown
  children?: unknown
  ref?: Ref<unknown>
  onCameraReady?: () => void
  onPictureSaved?: (event: { nativeEvent: { data: unknown; id: number } }) => void
}

const PICTURE_SIZES = ['640x480', '1280x720', '1920x1080', '3024x4032']

const Canvas = (props: Record<string, unknown>) => createElement('canvas', props)

/**
 * The camera preview on the simulated phone: a drawn scene in place of `getUserMedia`, black until the camera
 * permission is granted, as the device shows it. Pictures are the current frame.
 */
export default function ExponentCamera({ facing = 'back', zoom = 0, mirror = false, animateShutter = true, active = true, ref, ...props }: Props) {
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const [paused, setPaused] = useState(false)
  const [shutter, setShutter] = useState(0)
  const granted = useSyncExternalStore(subscribe, () => getHost().getPermission('camera') === 'granted')
  const running = granted && active && !paused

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
        drawCameraFrame(element.getContext('2d')!, width, height, performance.now() / 1000, facing, zoom)
      }
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [granted, running, facing, zoom])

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
        const photo = capturePhoto({ facing, orientation, mirror, quality: options.quality ?? 1, zoom })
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
    [granted, facing, mirror, zoom, animateShutter, props.onPictureSaved],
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
