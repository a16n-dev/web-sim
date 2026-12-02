/**
 * Canvas drawing helpers for the simulator's made-up pictures: the camera's scenes and the sample photos. Everything
 * is drawn from a seed, so the same picture comes out every time.
 */

export function rng(seed: number): () => number {
  let state = seed * 2654435761
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let x = Math.imul(state ^ (state >>> 15), 1 | state)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

export function linear(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, colors: string[]) {
  const gradient = ctx.createLinearGradient(x0, y0, x1, y1)
  colors.forEach((color, index) => gradient.addColorStop(index / (colors.length - 1), color))
  ctx.fillStyle = gradient
}

export function radial(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, colors: string[]) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, r)
  colors.forEach((color, index) => gradient.addColorStop(index / (colors.length - 1), color))
  ctx.fillStyle = gradient
}

export function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}

export function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  const gradient = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 5)
  gradient.addColorStop(0, `${color}aa`)
  gradient.addColorStop(1, `${color}00`)
  ctx.fillStyle = gradient
  ctx.fillRect(x - r * 5, y - r * 5, r * 10, r * 10)
  circle(ctx, x, y, r, color)
}

export function cloud(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const puffs = [
    [0, 0, 1, 0.32],
    [0.35, -0.18, 0.5, 0.32],
    [-0.3, -0.1, 0.45, 0.28],
  ]
  ctx.beginPath()
  for (const [dx, dy, rx, ry] of puffs) {
    ctx.moveTo(x + dx * size + rx * size, y + dy * size)
    ctx.ellipse(x + dx * size, y + dy * size, rx * size, ry * size, 0, 0, Math.PI * 2)
  }
  ctx.fill()
}

export function hills(ctx: CanvasRenderingContext2D, w: number, base: number, height: number, color: string, phase: number) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(0, base)
  for (let x = 0; x <= w; x += w / 24) {
    ctx.lineTo(x, base - height * (0.5 + 0.5 * Math.sin(x / w * 5 + phase)) * (0.6 + 0.4 * Math.sin(x / w * 13 + phase * 2)))
  }
  ctx.lineTo(w, base + height)
  ctx.lineTo(0, base + height)
  ctx.fill()
}

export function ridge(ctx: CanvasRenderingContext2D, w: number, top: number, bottom: number, roughness: number, color: string, random: () => number) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(0, bottom)
  let y = top + roughness * random()
  ctx.lineTo(0, y)
  const steps = 14
  for (let i = 1; i <= steps; i++) {
    y = Math.min(bottom, Math.max(top - roughness, y + (random() - 0.5) * roughness * 1.6))
    ctx.lineTo((w * i) / steps, y)
  }
  ctx.lineTo(w, bottom)
  ctx.fill()
}

export function pine(ctx: CanvasRenderingContext2D, x: number, base: number, height: number, color: string) {
  ctx.fillStyle = color
  for (let tier = 0; tier < 3; tier++) {
    const top = base - height * (0.45 + tier * 0.27)
    const width = height * (0.32 - tier * 0.07)
    ctx.beginPath()
    ctx.moveTo(x, top - height * 0.2)
    ctx.lineTo(x + width, base - height * tier * 0.27)
    ctx.lineTo(x - width, base - height * tier * 0.27)
    ctx.fill()
  }
  ctx.fillRect(x - height * 0.025, base - height * 0.05, height * 0.05, height * 0.1)
}

export function tree(ctx: CanvasRenderingContext2D, x: number, base: number, height: number, sway: number) {
  ctx.save()
  ctx.translate(x, base)
  ctx.rotate(sway)
  ctx.fillStyle = '#5b4030'
  ctx.fillRect(-height * 0.04, -height * 0.55, height * 0.08, height * 0.55)
  const leaves = ['#3f6e33', '#4f8240', '#5f9a4c']
  leaves.forEach((color, index) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.ellipse(-height * 0.12 + index * height * 0.12, -height * (0.7 + (index % 2) * 0.12), height * 0.24, height * 0.22, 0, 0, Math.PI * 2)
    ctx.fill()
  })
  ctx.restore()
}

export function wave(ctx: CanvasRenderingContext2D, w: number, top: number, bottom: number, amplitude: number, random: () => number) {
  ctx.beginPath()
  ctx.moveTo(0, bottom)
  ctx.lineTo(0, top)
  const phase = random() * Math.PI * 2
  for (let x = 0; x <= w; x += w / 20) {
    ctx.lineTo(x, top + Math.sin(x / w * 6 + phase) * amplitude)
  }
  ctx.lineTo(w, bottom)
  ctx.fill()
}

export function wood(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number) {
  linear(ctx, 0, 0, w, h, ['#a87b56', '#8f6443', '#7a5337'])
  ctx.fillRect(0, 0, w, h)
  const plank = h / 5
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = `rgba(60, 35, 20, ${0.1 + random() * 0.15})`
    ctx.fillRect(0, i * plank, w, plank)
    ctx.fillStyle = 'rgba(40, 22, 12, 0.5)'
    ctx.fillRect(0, i * plank, w, Math.max(1, h * 0.003))
    ctx.strokeStyle = 'rgba(50, 30, 15, 0.18)'
    ctx.lineWidth = 1
    for (let g = 0; g < 6; g++) {
      const y = i * plank + plank * random()
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.bezierCurveTo(w * 0.3, y + plank * 0.1, w * 0.6, y - plank * 0.1, w, y)
      ctx.stroke()
    }
  }
}

export function shadowed(ctx: CanvasRenderingContext2D, draw: () => void) {
  ctx.save()
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)'
  ctx.shadowBlur = Math.min(ctx.canvas.width, ctx.canvas.height) * 0.04
  ctx.shadowOffsetY = Math.min(ctx.canvas.width, ctx.canvas.height) * 0.015
  draw()
  ctx.restore()
}

export function vignette(ctx: CanvasRenderingContext2D, w: number, h: number, strength: number) {
  const gradient = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75)
  gradient.addColorStop(0, 'rgba(0, 0, 0, 0)')
  gradient.addColorStop(1, `rgba(0, 0, 0, ${strength})`)
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, w, h)
}

/** Sensor noise: a small random tile, laid over the whole frame. */
export function grain(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number, strength: number) {
  const size = 96
  const tile = document.createElement('canvas')
  tile.width = size
  tile.height = size
  const tileCtx = tile.getContext('2d')!
  const image = tileCtx.createImageData(size, size)
  const random = rng(seed + 1)
  for (let i = 0; i < image.data.length; i += 4) {
    const value = random() * 255
    image.data[i] = value
    image.data[i + 1] = value
    image.data[i + 2] = value
    image.data[i + 3] = 255 * strength
  }
  tileCtx.putImageData(image, 0, 0)
  ctx.save()
  ctx.fillStyle = ctx.createPattern(tile, 'repeat')!
  ctx.globalCompositeOperation = 'overlay'
  ctx.fillRect(0, 0, w, h)
  ctx.restore()
}

export function loadImage(uri: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`Could not load the image at ${uri.slice(0, 60)}`))
    image.src = uri
  })
}
