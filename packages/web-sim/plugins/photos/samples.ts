import { circle, cloud, glow, grain, linear, pine, radial, ridge, rng, shadowed, vignette, wave, wood } from '../../src/runtime/draw.ts'

/**
 * The library's sample photos, drawn on a canvas from a scene and a seed: no image files, no network.
 */

export type SceneKind = 'mountains' | 'beach' | 'city' | 'forest' | 'dunes' | 'aurora' | 'salad' | 'coffee' | 'bokeh' | 'lake'

export function drawSample(ctx: CanvasRenderingContext2D, scene: SceneKind, seed: number, w: number, h: number) {
  const random = rng(seed)
  switch (scene) {
    case 'mountains':
      return mountains(ctx, w, h, random, false)
    case 'lake':
      return mountains(ctx, w, h, random, true)
    case 'beach':
      return beach(ctx, w, h, random)
    case 'city':
      return city(ctx, w, h, random)
    case 'forest':
      return forest(ctx, w, h, random)
    case 'dunes':
      return dunes(ctx, w, h, random)
    case 'aurora':
      return aurora(ctx, w, h, random)
    case 'salad':
      return salad(ctx, w, h, random)
    case 'coffee':
      return coffee(ctx, w, h, random)
    case 'bokeh':
      return bokeh(ctx, w, h, random)
  }
}

function finish(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  vignette(ctx, w, h, 0.3)
  grain(ctx, w, h, seed, 0.035)
}

function mountains(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number, lake: boolean) {
  const sunset = random() > 0.4
  const horizon = h * (lake ? 0.55 : 0.68)
  linear(ctx, 0, 0, 0, horizon, sunset ? ['#2c3e74', '#c4637a', '#f6b26b', '#fbe3a1'] : ['#3d7cc9', '#8cbbe8', '#dceaf5'])
  ctx.fillRect(0, 0, w, horizon)
  const sunX = w * (0.25 + random() * 0.5)
  glow(ctx, sunX, horizon * (sunset ? 0.82 : 0.3), Math.min(w, h) * 0.06, sunset ? '#fff1c1' : '#ffffff')
  const layers = sunset ? ['#8c5a7d', '#6a4170', '#45305a', '#2a1f3d'] : ['#9fb6cf', '#7590ad', '#4f6886', '#2f435c']
  layers.forEach((color, index) => {
    ridge(ctx, w, horizon - h * (0.28 - index * 0.06), horizon, h * (0.14 - index * 0.02), color, random)
  })
  if (lake) {
    // The water mirrors what is above it, darker and rippled.
    ctx.save()
    ctx.globalAlpha = 0.75
    ctx.translate(0, horizon * 2)
    ctx.scale(1, -1)
    ctx.drawImage(ctx.canvas, 0, 0, w, horizon, 0, 0, w, horizon)
    ctx.restore()
    ctx.fillStyle = 'rgba(20, 30, 60, 0.35)'
    ctx.fillRect(0, horizon, w, h - horizon)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)'
    for (let i = 0; i < 40; i++) {
      const y = horizon + (h - horizon) * random()
      ctx.lineWidth = 1 + random() * 2
      ctx.beginPath()
      const x = w * random()
      ctx.moveTo(x, y)
      ctx.lineTo(x + w * (0.05 + random() * 0.15), y)
      ctx.stroke()
    }
  } else {
    linear(ctx, 0, horizon, 0, h, sunset ? ['#2a1f3d', '#1a1428'] : ['#3d5a3a', '#26391f'])
    ctx.fillRect(0, horizon, w, h - horizon)
    for (let i = 0; i < 14; i++) {
      pine(ctx, w * random(), horizon + (h - horizon) * (0.3 + random() * 0.7), h * (0.08 + random() * 0.1), sunset ? '#120d1c' : '#1b2a16')
    }
  }
  finish(ctx, w, h, 3)
}

function beach(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number) {
  const horizon = h * (0.42 + random() * 0.08)
  linear(ctx, 0, 0, 0, horizon, ['#4a90d9', '#9ccbef', '#f4e7cf'])
  ctx.fillRect(0, 0, w, horizon)
  glow(ctx, w * (0.2 + random() * 0.6), horizon * 0.35, Math.min(w, h) * 0.05, '#fffbe8')
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)'
  for (let i = 0; i < 3; i++) {
    cloud(ctx, w * random(), horizon * (0.15 + random() * 0.4), w * (0.08 + random() * 0.08))
  }
  linear(ctx, 0, horizon, 0, h * 0.75, ['#1f6fa8', '#2f9fc2', '#6fd0d6'])
  ctx.fillRect(0, horizon, w, h)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)'
  for (let i = 0; i < 30; i++) {
    const y = horizon + (h * 0.75 - horizon) * Math.pow(random(), 0.7)
    ctx.lineWidth = 1 + (y - horizon) / h * 6
    ctx.beginPath()
    const x = w * random()
    ctx.moveTo(x, y)
    ctx.lineTo(x + w * (0.04 + random() * 0.12), y)
    ctx.stroke()
  }
  // Sand with a wet edge and foam.
  const shore = h * 0.7
  ctx.fillStyle = '#e8d3a8'
  wave(ctx, w, shore, h, h * 0.02, random)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'
  wave(ctx, w, shore - h * 0.005, shore + h * 0.012, h * 0.02, random)
  ctx.fillStyle = '#d9c08f'
  wave(ctx, w, shore + h * 0.06, h, h * 0.01, random)
  // A palm leaning in from the side.
  const base = random() > 0.5 ? w * 0.9 : w * 0.1
  const lean = base > w / 2 ? -1 : 1
  ctx.strokeStyle = '#5a4030'
  ctx.lineWidth = w * 0.025
  ctx.beginPath()
  ctx.moveTo(base, h)
  ctx.quadraticCurveTo(base + lean * w * 0.02, h * 0.6, base + lean * w * 0.12, h * 0.35)
  ctx.stroke()
  ctx.fillStyle = '#2f5b2a'
  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2
    ctx.beginPath()
    ctx.ellipse(base + lean * w * 0.12 + Math.cos(angle) * w * 0.08, h * 0.35 + Math.sin(angle) * h * 0.03, w * 0.1, h * 0.015, angle, 0, Math.PI * 2)
    ctx.fill()
  }
  finish(ctx, w, h, 7)
}

function city(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number) {
  linear(ctx, 0, 0, 0, h, ['#0b1026', '#1d2756', '#5b3f78', '#c26b6b'])
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)'
  for (let i = 0; i < 80; i++) {
    ctx.fillRect(w * random(), h * 0.5 * random(), 1.5, 1.5)
  }
  glow(ctx, w * (0.15 + random() * 0.7), h * 0.15, Math.min(w, h) * 0.035, '#f4f1e0')
  for (let row = 0; row < 2; row++) {
    let x = -w * 0.05
    while (x < w) {
      const bw = w * (0.07 + random() * 0.09)
      const bh = h * (row === 0 ? 0.25 + random() * 0.35 : 0.15 + random() * 0.25)
      const top = h - bh
      ctx.fillStyle = row === 0 ? '#1a1d33' : '#0d0f1d'
      ctx.fillRect(x, top, bw, bh)
      const cols = Math.max(2, Math.floor(bw / (w * 0.018)))
      const rows = Math.floor(bh / (h * 0.022))
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          if (random() > (row === 0 ? 0.55 : 0.7)) {
            ctx.fillStyle = random() > 0.2 ? 'rgba(255, 210, 120, 0.85)' : 'rgba(170, 220, 255, 0.8)'
            ctx.fillRect(x + (c + 0.25) * (bw / cols), top + (r + 0.4) * (h * 0.022), (bw / cols) * 0.5, h * 0.011)
          }
        }
      }
      x += bw + w * 0.01
    }
  }
  finish(ctx, w, h, 13)
}

function forest(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number) {
  linear(ctx, 0, 0, 0, h, ['#cfe3d6', '#9fc4ae', '#4e7a5d'])
  ctx.fillRect(0, 0, w, h)
  // Light through the trees.
  ctx.save()
  ctx.globalAlpha = 0.18
  ctx.fillStyle = '#fff8dc'
  for (let i = 0; i < 5; i++) {
    const x = w * random()
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x + w * 0.08, 0)
    ctx.lineTo(x + w * 0.35, h)
    ctx.lineTo(x + w * 0.2, h)
    ctx.fill()
  }
  ctx.restore()
  const colors = ['#7fa58c', '#5c8a6c', '#3e6b4f', '#244a33', '#15301f']
  colors.forEach((color, layer) => {
    const count = 6 + layer * 3
    for (let i = 0; i < count; i++) {
      pine(ctx, w * (i / count + random() * 0.08), h * (0.6 + layer * 0.09), h * (0.16 + layer * 0.06 + random() * 0.08), color)
    }
  })
  ctx.fillStyle = '#1d2e1c'
  ctx.fillRect(0, h * 0.95, w, h * 0.05)
  finish(ctx, w, h, 5)
}

function dunes(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number) {
  linear(ctx, 0, 0, 0, h * 0.5, ['#f09a5a', '#f7c88a', '#fbe5bf'])
  ctx.fillRect(0, 0, w, h)
  glow(ctx, w * (0.3 + random() * 0.4), h * 0.3, Math.min(w, h) * 0.07, '#fff3d6')
  const shades = [
    ['#e3a467', '#c47d43'],
    ['#d48e52', '#a9632f'],
    ['#c27a3f', '#8f4f22'],
  ]
  shades.forEach(([light, dark], index) => {
    const top = h * (0.45 + index * 0.13)
    const peak = w * (0.2 + random() * 0.6)
    ctx.fillStyle = light
    ctx.beginPath()
    ctx.moveTo(0, top + h * 0.08)
    ctx.quadraticCurveTo(peak * 0.6, top - h * 0.02, peak, top)
    ctx.quadraticCurveTo(peak + (w - peak) * 0.5, top + h * 0.05, w, top + h * 0.09)
    ctx.lineTo(w, h)
    ctx.lineTo(0, h)
    ctx.fill()
    ctx.fillStyle = dark
    ctx.beginPath()
    ctx.moveTo(peak, top)
    ctx.quadraticCurveTo(peak + w * 0.1, top + h * 0.15, peak - w * 0.05, h)
    ctx.lineTo(w, h)
    ctx.lineTo(w, top + h * 0.09)
    ctx.quadraticCurveTo(peak + (w - peak) * 0.5, top + h * 0.05, peak, top)
    ctx.fill()
  })
  finish(ctx, w, h, 6)
}

function aurora(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number) {
  linear(ctx, 0, 0, 0, h, ['#030814', '#0a1a33', '#12324a'])
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
  for (let i = 0; i < 160; i++) {
    const size = random() * 1.8 + 0.4
    ctx.fillRect(w * random(), h * 0.75 * random(), size, size)
  }
  ctx.save()
  ctx.filter = `blur(${Math.round(Math.min(w, h) * 0.03)}px)`
  ctx.globalCompositeOperation = 'lighter'
  const bands = [
    ['rgba(60, 255, 160, 0.5)', 0.3],
    ['rgba(80, 200, 255, 0.35)', 0.42],
    ['rgba(190, 90, 255, 0.3)', 0.22],
  ] as const
  for (const [color, y] of bands) {
    ctx.strokeStyle = color
    ctx.lineWidth = h * 0.08
    ctx.beginPath()
    ctx.moveTo(-w * 0.1, h * (y + random() * 0.1))
    ctx.bezierCurveTo(w * 0.3, h * (y - 0.15 + random() * 0.1), w * 0.6, h * (y + 0.2 * random()), w * 1.1, h * (y - 0.1 + random() * 0.1))
    ctx.stroke()
  }
  ctx.restore()
  ridge(ctx, w, h * 0.72, h, h * 0.08, '#050a10', random)
  finish(ctx, w, h, 2)
}

function salad(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number) {
  wood(ctx, w, h, random)
  const cx = w * 0.5
  const cy = h * 0.5
  const r = Math.min(w, h) * 0.36
  shadowed(ctx, () => circle(ctx, cx, cy, r, '#f4f1ec'))
  circle(ctx, cx, cy, r * 0.82, '#e9e4dc')
  const greens = ['#4f8a3c', '#6aa84f', '#86c06a', '#3b6e2c']
  for (let i = 0; i < 70; i++) {
    const angle = random() * Math.PI * 2
    const distance = Math.sqrt(random()) * r * 0.72
    ctx.fillStyle = greens[i % greens.length]
    ctx.beginPath()
    ctx.ellipse(cx + Math.cos(angle) * distance, cy + Math.sin(angle) * distance, r * 0.12, r * 0.06, random() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
  }
  for (let i = 0; i < 8; i++) {
    const angle = random() * Math.PI * 2
    const distance = Math.sqrt(random()) * r * 0.6
    circle(ctx, cx + Math.cos(angle) * distance, cy + Math.sin(angle) * distance, r * 0.08, '#d9412b')
    circle(ctx, cx + Math.cos(angle) * distance - r * 0.02, cy + Math.sin(angle) * distance - r * 0.02, r * 0.025, 'rgba(255,255,255,0.35)')
  }
  for (let i = 0; i < 10; i++) {
    const angle = random() * Math.PI * 2
    const distance = Math.sqrt(random()) * r * 0.6
    ctx.fillStyle = '#f2e3a0'
    ctx.fillRect(cx + Math.cos(angle) * distance, cy + Math.sin(angle) * distance, r * 0.08, r * 0.08)
  }
  // A fork beside the bowl.
  ctx.fillStyle = '#c9ccd1'
  const fx = cx + r * 1.2 > w * 0.95 ? cx - r * 1.2 : cx + r * 1.2
  ctx.fillRect(fx - r * 0.02, cy - r * 0.3, r * 0.04, r * 0.9)
  for (let i = -1.5; i <= 1.5; i++) {
    ctx.fillRect(fx + i * r * 0.035 - r * 0.008, cy - r * 0.55, r * 0.016, r * 0.28)
  }
  finish(ctx, w, h, 9)
}

function coffee(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number) {
  wood(ctx, w, h, random)
  const cx = w * (0.45 + random() * 0.1)
  const cy = h * (0.45 + random() * 0.1)
  const r = Math.min(w, h) * 0.3
  shadowed(ctx, () => circle(ctx, cx, cy, r * 1.15, '#f6f4f0'))
  circle(ctx, cx, cy, r * 0.95, '#ebe7e1')
  circle(ctx, cx, cy, r * 0.8, '#ffffff')
  circle(ctx, cx, cy, r * 0.7, '#6b3f22')
  radial(ctx, cx, cy, r * 0.7, ['#c8925f', '#8a5530', '#5a3219'])
  ctx.beginPath()
  ctx.arc(cx, cy, r * 0.7, 0, Math.PI * 2)
  ctx.fill()
  // A latte-art heart.
  ctx.fillStyle = '#f3e6d3'
  ctx.beginPath()
  ctx.arc(cx - r * 0.13, cy - r * 0.08, r * 0.17, 0, Math.PI * 2)
  ctx.arc(cx + r * 0.13, cy - r * 0.08, r * 0.17, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(cx - r * 0.29, cy - r * 0.02)
  ctx.lineTo(cx + r * 0.29, cy - r * 0.02)
  ctx.lineTo(cx, cy + r * 0.32)
  ctx.fill()
  // The handle and a spoon.
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(cx + r * 0.78, cy - r * 0.08, r * 0.3, r * 0.16)
  ctx.fillStyle = '#c9ccd1'
  ctx.beginPath()
  ctx.ellipse(cx - r * 0.2, cy + r * 1.0, r * 0.1, r * 0.06, 0.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.save()
  ctx.translate(cx - r * 0.2, cy + r * 1.0)
  ctx.rotate(0.2)
  ctx.fillRect(r * 0.08, -r * 0.015, r * 0.6, r * 0.03)
  ctx.restore()
  finish(ctx, w, h, 4)
}

function bokeh(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number) {
  linear(ctx, 0, 0, w, h, ['#1b1030', '#3a1d4f', '#14243f'])
  ctx.fillRect(0, 0, w, h)
  const hues = [30, 45, 320, 200, 280]
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 45; i++) {
    const r = Math.min(w, h) * (0.03 + random() * 0.08)
    const hue = hues[Math.floor(random() * hues.length)]
    const x = w * random()
    const y = h * random() * 0.8
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r)
    gradient.addColorStop(0, `hsla(${hue}, 90%, 70%, 0.35)`)
    gradient.addColorStop(0.8, `hsla(${hue}, 90%, 60%, 0.25)`)
    gradient.addColorStop(1, `hsla(${hue}, 90%, 60%, 0)`)
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
  // Flowers in focus at the bottom.
  for (let i = 0; i < 5; i++) {
    const x = w * (0.1 + i * 0.2 + random() * 0.05)
    const y = h * (0.78 + random() * 0.12)
    ctx.strokeStyle = '#2e5a2c'
    ctx.lineWidth = Math.max(2, w * 0.008)
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + w * 0.01, h)
    ctx.stroke()
    const r = Math.min(w, h) * 0.035
    for (let p = 0; p < 6; p++) {
      const angle = (p / 6) * Math.PI * 2
      circle(ctx, x + Math.cos(angle) * r, y + Math.sin(angle) * r, r * 0.75, i % 2 ? '#f7c4d8' : '#fbe7a1')
    }
    circle(ctx, x, y, r * 0.55, '#e5a32b')
  }
  finish(ctx, w, h, 12)
}
