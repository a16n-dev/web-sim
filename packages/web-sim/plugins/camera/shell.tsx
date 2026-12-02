import { CameraIcon } from '@phosphor-icons/react'
import { useEffect, useRef } from 'react'
import { CAMERA_SCENES, downscaleImage, drawCameraFrame, type CameraFacing, type CameraFeed } from 'web-sim/runtime'
import { Button, defineShellPlugin, Field, FileButton, readDataUrl, Row, Select, TextField, Toggle } from 'web-sim/shell'
import { BARCODE_TYPES, type BarcodeType, type CameraState, feedOf, type FeedChoice, INITIAL_CAMERA, type Scan } from './state.ts'

/** A small live view of a feed, as the camera sees it. */
function FeedPreview({ feed, mirror }: { feed: CameraFeed; mirror: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const element = canvas.current
    if (element === null) {
      return
    }
    let frame = 0
    const draw = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      element.width = Math.round(element.clientWidth * ratio)
      element.height = Math.round(element.clientHeight * ratio)
      if (element.width > 0) {
        drawCameraFrame(element.getContext('2d')!, element.width, element.height, performance.now() / 1000, feed)
      }
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [feed])
  return <canvas ref={canvas} style={{ width: 72, height: 96, flex: 'none', borderRadius: 6, background: '#000', transform: mirror ? 'scaleX(-1)' : undefined }} />
}

function FeedField({ facing, state, set }: { facing: CameraFacing; state: CameraState; set: (patch: Partial<CameraState>) => void }) {
  const image = facing === 'back' ? state.backImage : state.frontImage
  const imageKey = facing === 'back' ? 'backImage' : 'frontImage'
  const label = facing === 'back' ? 'Back camera' : 'Front camera'
  const options = [
    ...Object.entries(CAMERA_SCENES).map(([value, title]) => ({ value: value as FeedChoice, label: title })),
    ...(image !== null ? [{ value: 'image' as const, label: 'Uploaded image' }] : []),
  ]
  const upload = async (files: File[]) => {
    const photo = await downscaleImage(await readDataUrl(files[0]), 1280)
    set({ [facing]: 'image', [imageKey]: photo.uri })
  }
  return (
    <Field label={label}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <FeedPreview feed={feedOf(state, facing)} mirror={facing === 'front'} />
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
          <Select label={label} value={state[facing]} options={options} onChange={(choice) => set({ [facing]: choice })} />
          <FileButton accept="image/*" title={`Upload an image for the ${label.toLowerCase()}`} onFiles={upload}>
            Upload
          </FileButton>
        </div>
      </div>
    </Field>
  )
}

export default defineShellPlugin<CameraState>({
  id: 'camera',
  title: 'Camera',
  icon: CameraIcon,
  initialState: INITIAL_CAMERA,
  actions: {
    /**
     * Shows a barcode to the camera: a mounted `CameraView` that scans reports it. Without `data`, the panel's code.
     * Returns whether a camera read it.
     */
    scan: (context, args) => {
      const state = context.state()
      const scan: Scan = { data: state.code, type: state.codeType, ...(args as Partial<Scan> | undefined) }
      context.set({ code: scan.data, codeType: scan.type as BarcodeType })
      let read = 0
      // The app's side answers at once, while the event is delivered.
      const off = context.on('scanned', () => {
        read += 1
      })
      context.emit('scan', scan)
      off()
      return { scanned: read > 0 }
    },
  },
  Panel: ({ state, set, run }) => {
    const on = (value: boolean) => (value ? 'On' : 'Off')
    return (
      <>
        <FeedField facing="back" state={state} set={set} />
        <FeedField facing="front" state={state} set={set} />
        <Field label="Barcode">
          <TextField label="Barcode data" value={state.code} onChange={(code) => set({ code })} />
          <Row>
            <div style={{ flex: 1 }}>
              <Select label="Barcode type" value={state.codeType} options={BARCODE_TYPES.map((type) => ({ value: type, label: type }))} onChange={(codeType) => set({ codeType })} />
            </div>
            <Button disabled={!state.scanning} onClick={() => run('scan')} title="Show this barcode to the scanning camera">
              Scan
            </Button>
          </Row>
        </Field>
        <Toggle label="Auto-scan QR scene" checked={state.autoScan} onChange={(autoScan) => set({ autoScan })} />
        <Field label="Preview" value={state.preview === null ? 'Off' : state.preview === 'back' ? 'Back' : 'Front'} />
        <Field label="Scanner" value={on(state.scanning)} />
        <Field label="Torch" value={on(state.torch)} />
        <Field label="Flash" value={state.flash[0].toUpperCase() + state.flash.slice(1)} />
      </>
    )
  },
})
