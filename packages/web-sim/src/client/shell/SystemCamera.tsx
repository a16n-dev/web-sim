import { Check, Fingerprint, RotateCcw, SwitchCamera, X, Zap } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { DialogResult, Orientation, Platform } from '../../runtime/index.ts'
import { capturePhoto, drawCameraFrame, type CameraFacing, type CameraFeed as Feed, type CapturedPhoto } from '../../runtime/media.ts'

/**
 * A camera feed on a canvas that fills its parent, redrawn every frame. The front camera's preview is
 * mirrored, as phones show it.
 */
export function CameraFeed({ facing, feed, zoom = 0, paused = false }: { facing: CameraFacing; feed: Feed; zoom?: number; paused?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const element = canvas.current
    if (element === null || paused) {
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
        drawCameraFrame(element.getContext('2d')!, width, height, performance.now() / 1000, feed, { zoom })
      }
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [feed, zoom, paused])
  return <canvas ref={canvas} className="ws-camera-feed" style={{ transform: facing === 'front' ? 'scaleX(-1)' : undefined }} />
}

/**
 * The system camera that `launchCameraAsync` opens: iOS's camera with Retake / Use Photo, or Android's camera with
 * its review step.
 */
export function SystemCamera({
  platform,
  initialFacing,
  feeds,
  orientation,
  respond,
}: {
  platform: Platform
  initialFacing: CameraFacing
  feeds: Record<CameraFacing, Feed>
  orientation: Orientation
  respond: (result: DialogResult) => void
}) {
  const [facing, setFacing] = useState(initialFacing)
  const [photo, setPhoto] = useState<CapturedPhoto | null>(null)
  const [shutter, setShutter] = useState(0)
  const take = () => {
    setShutter((count) => count + 1)
    setPhoto(capturePhoto({ facing, feed: feeds[facing], orientation }))
  }
  const flip = () => setFacing((current) => (current === 'back' ? 'front' : 'back'))
  const cancel = () => respond({ button: 0 })
  const use = () => photo && respond({ button: 1, photo })
  const view = (
    <div className="ws-camera-view">
      {photo === null ? <CameraFeed facing={facing} feed={feeds[facing]} /> : <img src={photo.uri} alt="" className="ws-camera-feed" draggable={false} />}
      {shutter > 0 && <div key={shutter} className="ws-camera-shutter" />}
    </div>
  )
  if (platform === 'android') {
    return (
      <div className="ws-camera ws-camera-android">
        {view}
        <div className="ws-camera-controls">
          {photo === null ? (
            <>
              <button type="button" className="ws-camera-round" title="Close" aria-label="Close" onClick={cancel}>
                <X size={22} />
              </button>
              <button type="button" className="ws-shutter" title="Take photo" aria-label="Take photo" onClick={take} />
              <button type="button" className="ws-camera-round" title="Switch camera" aria-label="Switch camera" onClick={flip}>
                <SwitchCamera size={22} />
              </button>
            </>
          ) : (
            <>
              <button type="button" className="ws-camera-round" title="Retake" aria-label="Retake" onClick={() => setPhoto(null)}>
                <RotateCcw size={22} />
              </button>
              <button type="button" className="ws-camera-round ws-camera-done" title="Done" aria-label="Done" onClick={use}>
                <Check size={28} />
              </button>
              <button type="button" className="ws-camera-round" title="Cancel" aria-label="Cancel" onClick={cancel}>
                <X size={22} />
              </button>
            </>
          )}
        </div>
      </div>
    )
  }
  return (
    <div className="ws-camera ws-camera-ios">
      <div className="ws-camera-top">
        {photo === null && (
          <button type="button" className="ws-camera-flash" title="Flash" aria-label="Flash">
            <Zap size={18} />
          </button>
        )}
      </div>
      {view}
      <div className="ws-camera-bottom">
        {photo === null ? (
          <>
            <div className="ws-camera-mode">PHOTO</div>
            <div className="ws-camera-row">
              <button type="button" className="ws-camera-text" onClick={cancel}>
                Cancel
              </button>
              <button type="button" className="ws-shutter" title="Take Picture" aria-label="Take Picture" onClick={take} />
              <button type="button" className="ws-camera-round" title="Switch Camera" aria-label="Switch Camera" onClick={flip}>
                <SwitchCamera size={22} />
              </button>
            </div>
          </>
        ) : (
          <div className="ws-camera-row ws-camera-review">
            <button type="button" className="ws-camera-text" onClick={() => setPhoto(null)}>
              Retake
            </button>
            <button type="button" className="ws-camera-text" onClick={use}>
              Use Photo
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * iOS's Touch ID prompt, for iPhones with a home button, with the simulator's controls for what the sensor feels.
 */
export function TouchId({
  app,
  reason,
  cancelLabel,
  respond,
}: {
  app: string
  reason?: string
  cancelLabel?: string
  respond: (result: DialogResult) => void
}) {
  return (
    <div className="ws-scrim ws-scrim-center">
      <div className="ws-ios-alert" role="alertdialog">
        <div className="ws-ios-alert-text">
          <div className="ws-touchid-icon">
            <Fingerprint size={52} strokeWidth={1.4} />
          </div>
          <div className="ws-ios-alert-title">Touch ID for “{app}”</div>
          {reason && <div className="ws-ios-alert-message">{reason}</div>}
        </div>
        <div className="ws-ios-alert-buttons">
          <button type="button" className="ws-ios-alert-button" onClick={() => respond({ button: 2 })}>
            {cancelLabel ?? 'Cancel'}
          </button>
        </div>
      </div>
      <div className="ws-sim-controls">
        <button type="button" onClick={() => respond({ button: 0 })}>
          Matching finger
        </button>
        <button type="button" onClick={() => respond({ button: 1 })}>
          Non-matching finger
        </button>
      </div>
    </div>
  )
}
