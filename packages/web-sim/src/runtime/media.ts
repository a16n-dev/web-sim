import type { Orientation } from '../devices/types.ts'
import { circle, cloud, glow, grain, hills, linear, loadImage, rng, shadowed, tree, vignette, wood } from './draw.ts'

/**
 * The simulated camera's feed, and the image helpers the camera and the photo modules share. A feed is a drawn
 * scene, plainly not a real photo, that moves a little as a hand-held phone would; or an image the user gave it.
 */

export type CameraFacing = 'front' | 'back'

export type CapturedPhoto = { uri: string; width: number; height: number }

/** The drawn scenes a camera can look at. */
export const CAMERA_SCENES = {
  park: 'Park',
  selfie: 'Indoor figure',
  desk: 'Desk with a document',
  qr: 'QR code on a table',
  dark: 'Dark room',
} as const

export type CameraScene = keyof typeof CAMERA_SCENES

/** What a camera sees: a drawn scene (the QR scene draws `code`), or an image as a data URL. */
export type CameraFeed = { scene: CameraScene; code?: string } | { image: string }

/** What the camera's light is doing while it draws: the torch lights up a dark scene. */
export type FrameOptions = { zoom?: number; torch?: boolean }

/**
 * One frame of the camera feed at time `t` (seconds). The preview of the front camera is mirrored by whoever draws
 * it, as phones mirror it.
 */
export function drawCameraFrame(ctx: CanvasRenderingContext2D, width: number, height: number, t: number, feed: CameraFeed, options: FrameOptions = {}) {
  ctx.save()
  const sway = Math.min(width, height) * 0.006
  const scale = 1.04 + (options.zoom ?? 0) * 3
  ctx.translate(width / 2 + Math.sin(t * 0.9) * sway, height / 2 + Math.cos(t * 1.3) * sway)
  ctx.scale(scale, scale)
  ctx.translate(-width / 2, -height / 2)
  if ('image' in feed) {
    drawImageFeed(ctx, width, height, feed.image)
  } else {
    switch (feed.scene) {
      case 'park':
        drawPark(ctx, width, height, t)
        break
      case 'selfie':
        drawSelfie(ctx, width, height, t)
        break
      case 'desk':
        drawDesk(ctx, width, height)
        break
      case 'qr':
        drawQrTable(ctx, width, height, feed.code ?? '')
        break
      case 'dark':
        drawDarkRoom(ctx, width, height, t, options.torch ?? false)
        break
    }
  }
  ctx.restore()
  vignette(ctx, width, height, 0.35)
  const dark = 'scene' in feed && feed.scene === 'dark' && !options.torch
  grain(ctx, width, height, Math.floor(t * 24), dark ? 0.16 : 0.05)
  // A mark in the corner, so a captured frame is never taken for a real photo.
  const size = Math.max(9, Math.round(Math.min(width, height) * 0.022))
  ctx.font = `600 ${size}px -apple-system, system-ui, sans-serif`
  ctx.fillStyle = dark ? 'rgba(255, 255, 255, 0.25)' : 'rgba(255, 255, 255, 0.55)'
  ctx.textAlign = 'right'
  ctx.textBaseline = 'bottom'
  ctx.fillText('web-sim', width - size, height - size)
}

/**
 * Takes a picture: the current frame, in the device's orientation, as a JPEG data URL. The front camera's picture
 * is not mirrored unless `mirror` is set, as on the device.
 */
export function capturePhoto(options: { facing: CameraFacing; feed: CameraFeed; orientation?: Orientation; mirror?: boolean; quality?: number } & FrameOptions): CapturedPhoto {
  const [long, short] = options.facing === 'back' ? [2016, 1512] : [1440, 1080]
  const portrait = options.orientation !== 'landscape'
  const canvas = document.createElement('canvas')
  canvas.width = portrait ? short : long
  canvas.height = portrait ? long : short
  const ctx = canvas.getContext('2d')!
  if (options.mirror) {
    ctx.translate(canvas.width, 0)
    ctx.scale(-1, 1)
  }
  drawCameraFrame(ctx, canvas.width, canvas.height, performance.now() / 1000, options.feed, options)
  const quality = Math.min(Math.max(options.quality ?? 0.9, 0.1), 0.92)
  return { uri: canvas.toDataURL('image/jpeg', quality), width: canvas.width, height: canvas.height }
}

/**
 * Decoded images for image feeds, by data URL, so each frame draws without decoding again. A cache only: an image
 * not decoded yet draws black for a frame or two.
 */
const decoded = new Map<string, HTMLImageElement | null>()

function drawImageFeed(ctx: CanvasRenderingContext2D, w: number, h: number, uri: string) {
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, w, h)
  const image = decoded.get(uri)
  if (image === undefined) {
    if (decoded.size > 8) {
      decoded.clear()
    }
    decoded.set(uri, null)
    loadImage(uri).then(
      (loaded) => decoded.set(uri, loaded),
      () => undefined,
    )
    return
  }
  if (image === null) {
    return
  }
  // Fills the frame, cropping the image about its centre, as a camera's preview fills the screen.
  const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight)
  const dw = image.naturalWidth * scale
  const dh = image.naturalHeight * scale
  ctx.drawImage(image, (w - dw) / 2, (h - dh) / 2, dw, dh)
}

function drawPark(ctx: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const horizon = h * 0.58
  linear(ctx, 0, 0, 0, horizon, ['#5b9be0', '#a7cdf0', '#e3eef6'])
  ctx.fillRect(0, 0, w, horizon + 2)
  // Clouds drift across.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
  for (let i = 0; i < 4; i++) {
    const span = w * 1.6
    const x = ((i * 0.31 * span + t * w * 0.012 * (1 + i * 0.3)) % span) - w * 0.3
    cloud(ctx, x, h * (0.1 + i * 0.07), w * (0.12 + (i % 2) * 0.05))
  }
  hills(ctx, w, horizon, h * 0.08, '#8fae9a', 3)
  hills(ctx, w, horizon + h * 0.03, h * 0.05, '#6f9a6c', 7)
  linear(ctx, 0, horizon, 0, h, ['#6c9c4f', '#4f7f37', '#3a6328'])
  ctx.fillRect(0, horizon + h * 0.03, w, h)
  // A path into the distance.
  ctx.fillStyle = '#c9b48c'
  ctx.beginPath()
  ctx.moveTo(w * 0.47, horizon + h * 0.03)
  ctx.lineTo(w * 0.53, horizon + h * 0.03)
  ctx.lineTo(w * 0.85, h)
  ctx.lineTo(w * 0.25, h)
  ctx.closePath()
  ctx.fill()
  // Trees, the near one swaying.
  tree(ctx, w * 0.18, horizon + h * 0.1, h * 0.32, Math.sin(t * 1.1) * 0.015)
  tree(ctx, w * 0.82, horizon + h * 0.05, h * 0.2, Math.sin(t * 0.8 + 1) * 0.01)
  tree(ctx, w * 0.66, horizon + h * 0.035, h * 0.12, 0)
  // A bench.
  ctx.fillStyle = '#6b4a2f'
  ctx.fillRect(w * 0.6, h * 0.74, w * 0.22, h * 0.018)
  ctx.fillRect(w * 0.6, h * 0.71, w * 0.22, h * 0.012)
  ctx.fillRect(w * 0.62, h * 0.74, w * 0.012, h * 0.05)
  ctx.fillRect(w * 0.79, h * 0.74, w * 0.012, h * 0.05)
}

function drawSelfie(ctx: CanvasRenderingContext2D, w: number, h: number, t: number) {
  linear(ctx, 0, 0, w, h, ['#e9d9c4', '#d8c3a8', '#b99c7d'])
  ctx.fillRect(0, 0, w, h)
  // A window behind, bright.
  ctx.fillStyle = 'rgba(255, 252, 240, 0.85)'
  ctx.fillRect(w * 0.62, h * 0.08, w * 0.32, h * 0.34)
  ctx.fillStyle = '#c4ab8c'
  ctx.fillRect(w * 0.775, h * 0.08, w * 0.012, h * 0.34)
  ctx.fillRect(w * 0.62, h * 0.245, w * 0.32, h * 0.008)
  // A plant on a shelf.
  ctx.fillStyle = '#9a6b4c'
  ctx.fillRect(w * 0.05, h * 0.44, w * 0.14, h * 0.06)
  ctx.fillStyle = '#4f7d4a'
  for (let i = 0; i < 6; i++) {
    ctx.beginPath()
    ctx.ellipse(w * (0.08 + i * 0.016), h * (0.41 - (i % 3) * 0.03), w * 0.025, h * 0.045, (i - 2.5) * 0.35, 0, Math.PI * 2)
    ctx.fill()
  }
  // The figure: head and shoulders, breathing and bobbing a little.
  const bob = Math.sin(t * 1.6) * h * 0.006
  const cx = w * 0.5 + Math.sin(t * 0.7) * w * 0.01
  ctx.fillStyle = '#3c5a7a'
  ctx.beginPath()
  ctx.ellipse(cx, h * 1.02 + bob, w * 0.46, h * 0.3, 0, Math.PI, 0)
  ctx.fill()
  ctx.fillStyle = '#c99b7b'
  ctx.fillRect(cx - w * 0.07, h * 0.6 + bob, w * 0.14, h * 0.14)
  ctx.beginPath()
  ctx.ellipse(cx, h * 0.5 + bob, w * 0.17, h * 0.15, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#3b2a20'
  ctx.beginPath()
  ctx.ellipse(cx, h * 0.42 + bob, w * 0.18, h * 0.09, 0, Math.PI, 0)
  ctx.fill()
  ctx.fillStyle = 'rgba(50, 35, 25, 0.75)'
  ctx.beginPath()
  ctx.arc(cx - w * 0.06, h * 0.5 + bob, w * 0.012, 0, Math.PI * 2)
  ctx.arc(cx + w * 0.06, h * 0.5 + bob, w * 0.012, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(120, 60, 50, 0.7)'
  ctx.lineWidth = Math.max(1, w * 0.008)
  ctx.beginPath()
  ctx.arc(cx, h * 0.555 + bob, w * 0.05, 0.2 * Math.PI, 0.8 * Math.PI)
  ctx.stroke()
}

function drawDesk(ctx: CanvasRenderingContext2D, w: number, h: number) {
  wood(ctx, w, h, rng(31))
  // A sheet of paper, a little askew, with a heading, lines of text and a signature.
  const pw = Math.min(w * 0.72, h * 0.55)
  const ph = pw * 1.414
  ctx.save()
  ctx.translate(w * 0.5, h * 0.48)
  ctx.rotate(-0.06)
  shadowed(ctx, () => {
    ctx.fillStyle = '#fbfaf6'
    ctx.fillRect(-pw / 2, -ph / 2, pw, ph)
  })
  const margin = pw * 0.1
  const random = rng(7)
  ctx.fillStyle = '#2b2b2b'
  ctx.fillRect(-pw / 2 + margin, -ph / 2 + margin, pw * 0.45, ph * 0.025)
  ctx.fillStyle = '#9a9a9a'
  ctx.fillRect(-pw / 2 + margin, -ph / 2 + margin + ph * 0.04, pw * 0.3, ph * 0.012)
  ctx.fillStyle = '#5a5a5a'
  for (let line = 0; line < 22; line++) {
    const y = -ph / 2 + margin + ph * 0.1 + line * ph * 0.03
    if (line % 7 === 6) {
      continue
    }
    const length = line % 7 === 5 ? 0.3 + random() * 0.3 : 0.75 + random() * 0.05
    ctx.fillRect(-pw / 2 + margin, y, (pw - margin * 2) * length, ph * 0.008)
  }
  ctx.strokeStyle = '#1d3f8f'
  ctx.lineWidth = Math.max(1, pw * 0.006)
  ctx.beginPath()
  const sy = ph / 2 - margin * 1.2
  ctx.moveTo(-pw / 2 + margin, sy)
  for (let i = 0; i <= 12; i++) {
    ctx.lineTo(-pw / 2 + margin + i * pw * 0.025, sy + Math.sin(i * 1.7) * ph * 0.012)
  }
  ctx.stroke()
  ctx.restore()
  // A pen beside it, and the rim of a mug in the corner.
  ctx.save()
  ctx.translate(w * 0.86, h * 0.62)
  ctx.rotate(0.5)
  ctx.fillStyle = '#20232a'
  ctx.fillRect(-w * 0.012, -h * 0.13, w * 0.024, h * 0.26)
  ctx.fillStyle = '#c9a54a'
  ctx.fillRect(-w * 0.012, -h * 0.13, w * 0.024, h * 0.02)
  ctx.restore()
  circle(ctx, w * 0.06, h * 0.08, Math.min(w, h) * 0.16, '#e6e2dc')
  circle(ctx, w * 0.06, h * 0.08, Math.min(w, h) * 0.13, '#4a2c18')
}

/** A deterministic QR-like pattern for `code`: finder squares, timing lines and modules from its hash. */
function drawQrCode(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, code: string) {
  const n = 29
  const cell = size / n
  let seed = 7
  for (let i = 0; i < code.length; i++) {
    seed = (Math.imul(seed, 31) + code.charCodeAt(i)) | 0
  }
  const random = rng(seed)
  const finder = (r: number, c: number) => (r < 8 && c < 8) || (r < 8 && c >= n - 8) || (r >= n - 8 && c < 8)
  ctx.fillStyle = '#111'
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const on = finder(r, c) ? false : r === 6 || c === 6 ? (r + c) % 2 === 0 : random() > 0.52
      if (on) {
        ctx.fillRect(x + c * cell, y + r * cell, cell + 0.5, cell + 0.5)
      }
    }
  }
  for (const [r, c] of [
    [0, 0],
    [0, n - 7],
    [n - 7, 0],
  ]) {
    ctx.fillRect(x + c * cell, y + r * cell, cell * 7, cell * 7)
    ctx.fillStyle = '#fff'
    ctx.fillRect(x + (c + 1) * cell, y + (r + 1) * cell, cell * 5, cell * 5)
    ctx.fillStyle = '#111'
    ctx.fillRect(x + (c + 2) * cell, y + (r + 2) * cell, cell * 3, cell * 3)
  }
}

function drawQrTable(ctx: CanvasRenderingContext2D, w: number, h: number, code: string) {
  linear(ctx, 0, 0, w, h, ['#d9d4cc', '#c7c0b5', '#b3ab9f'])
  ctx.fillRect(0, 0, w, h)
  // A table tent card with the code, as on a café table.
  const size = Math.min(w, h) * 0.5
  const cx = w / 2
  const cy = h * 0.47
  shadowed(ctx, () => {
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.roundRect(cx - size * 0.62, cy - size * 0.75, size * 1.24, size * 1.5, size * 0.06)
    ctx.fill()
  })
  drawQrCode(ctx, cx - size / 2, cy - size / 2 - size * 0.08, size, code)
  ctx.fillStyle = '#333'
  ctx.font = `600 ${Math.round(size * 0.07)}px -apple-system, system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('Scan me', cx, cy + size * 0.6)
  // A glass beside it.
  circle(ctx, w * 0.12, h * 0.85, Math.min(w, h) * 0.12, 'rgba(255, 255, 255, 0.45)')
  circle(ctx, w * 0.12, h * 0.85, Math.min(w, h) * 0.1, 'rgba(210, 230, 240, 0.4)')
}

function drawDarkRoom(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, torch: boolean) {
  ctx.fillStyle = torch ? '#2a2622' : '#060606'
  ctx.fillRect(0, 0, w, h)
  // A window's faint outline, and a standby light.
  ctx.strokeStyle = torch ? 'rgba(120, 130, 150, 0.4)' : 'rgba(70, 80, 110, 0.35)'
  ctx.lineWidth = Math.max(2, w * 0.01)
  ctx.strokeRect(w * 0.58, h * 0.12, w * 0.3, h * 0.28)
  circle(ctx, w * 0.2, h * 0.7, Math.max(2, w * 0.006), `rgba(255, 60, 40, ${0.5 + Math.sin(t * 2) * 0.3})`)
  if (!torch) {
    return
  }
  // The torch lights what is in front of the phone: a chair and the floor, fading off at the edges.
  ctx.fillStyle = '#5b4636'
  ctx.fillRect(w * 0.3, h * 0.42, w * 0.4, h * 0.05)
  ctx.fillRect(w * 0.3, h * 0.18, w * 0.05, h * 0.3)
  ctx.fillRect(w * 0.32, h * 0.47, w * 0.03, h * 0.25)
  ctx.fillRect(w * 0.65, h * 0.47, w * 0.03, h * 0.25)
  const light = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.6)
  light.addColorStop(0, 'rgba(255, 248, 230, 0.35)')
  light.addColorStop(1, 'rgba(0, 0, 0, 0.6)')
  ctx.fillStyle = light
  ctx.fillRect(0, 0, w, h)
}

/**
 * Crops an image to an aspect ratio about its centre, as the system's crop step does by default.
 */
export async function cropToAspect(photo: CapturedPhoto, aspect: [number, number], quality = 0.9): Promise<CapturedPhoto> {
  const target = aspect[0] / aspect[1]
  let width = photo.width
  let height = photo.height
  if (width / height > target) {
    width = Math.round(height * target)
  } else {
    height = Math.round(width / target)
  }
  if (width === photo.width && height === photo.height) {
    return photo
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const image = await loadImage(photo.uri)
  canvas.getContext('2d')!.drawImage(image, (photo.width - width) / 2, (photo.height - height) / 2, width, height, 0, 0, width, height)
  return { uri: canvas.toDataURL('image/jpeg', Math.min(quality, 0.92)), width, height }
}

/** Re-encodes an image as a JPEG data URL no larger than `maxSize` on its long side. */
export async function downscaleImage(uri: string, maxSize: number, quality = 0.85): Promise<CapturedPhoto> {
  const image = await loadImage(uri)
  const scale = Math.min(1, maxSize / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  return { uri: canvas.toDataURL('image/jpeg', quality), width: canvas.width, height: canvas.height }
}

/** The bytes a data URL holds, and its base64 payload. */
export function dataUrlInfo(uri: string): { base64: string; size: number; mimeType: string } {
  const comma = uri.indexOf(',')
  const base64 = uri.slice(comma + 1)
  const mimeType = uri.slice(5, uri.indexOf(';'))
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0
  return { base64, size: Math.floor((base64.length * 3) / 4) - padding, mimeType }
}
