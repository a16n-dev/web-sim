import { domToCanvas } from 'modern-screenshot'
import { screenshotFileName } from '../../node/control.ts'

/** The phone's hardware, which a real screenshot doesn't have: the cutout. */
const CUTOUT = ['ws-island', 'ws-notch', 'ws-punch-hole']
/** The shell's own parts that aren't the phone: the input blocker, the resize handles. */
const SHELL = ['ws-screen-block', 'ws-resize']
/** Room around the frame for the side buttons, which stand 3 points out of it. */
const FRAME_MARGIN = 4

const ONE_LINE = 'data-ws-one-line'

let screenElement: HTMLElement | null = null

/** The drawn screen, set by the shell as it renders it. */
export function setScreenElement(element: HTMLElement | null): void {
  screenElement = element
}

export type Screenshot = { blob: Blob; width: number; height: number; pixelRatio: number }

export type ScreenshotOptions = {
  /** The device's pixel ratio: a point is this many pixels. */
  pixelRatio: number
  /**
   * With the drawn phone around the screen (the default), on a transparent background. Without, the screen alone, as
   * the phone would save it: no frame, rounded corners or cutout.
   */
  frame?: boolean
}

/** Draws the phone's screen, with the app and the system UI over it (status bar, alerts, the keyboard), as a PNG. */
export async function captureScreen({ pixelRatio, frame = true }: ScreenshotOptions): Promise<Screenshot> {
  const screen = screenElement
  const device = screen?.parentElement
  const slot = device?.parentElement
  if (screen === null || !screen.isConnected || !device || !slot) {
    throw new Error('The phone is not on screen.')
  }
  // Sizes in points: offset sizes are before the zoom the phone is drawn at, the bounding boxes after.
  const target = frame ? slot : screen
  const width = frame ? device.offsetWidth + FRAME_MARGIN * 2 : screen.offsetWidth
  const height = frame ? device.offsetHeight + FRAME_MARGIN * 2 : screen.offsetHeight
  const leftOut = frame ? SHELL : [...SHELL, ...CUTOUT]
  const marked = markOneLineText(screen)
  let canvas: HTMLCanvasElement
  try {
    canvas = await domToCanvas(target, {
      scale: pixelRatio,
      width,
      height,
      // Without the frame, a screenshot is the whole rectangle: no corners, and not where the screen sits in the
      // frame. Brightness and auto-lock dim the screen with a filter, which a phone's screenshot doesn't have.
      style: frame ? null : { borderRadius: '0', left: '0', top: '0', filter: 'none' },
      // The copies and the app's nodes belong to other windows, so `instanceof` this window's classes misses them.
      onCloneEachNode: (node) => {
        if (!isElement(node)) {
          return
        }
        if (node.hasAttribute(ONE_LINE)) {
          node.removeAttribute(ONE_LINE)
          node.style.whiteSpace = 'nowrap'
        }
        if (frame && node.classList.contains('ws-device')) {
          // At its own size, inside the margin, with the frame's rings but not its drop shadow.
          node.style.zoom = '1'
          node.style.left = `${FRAME_MARGIN}px`
          node.style.top = `${FRAME_MARGIN}px`
          node.style.boxShadow = insetShadows(getComputedStyle(device).boxShadow)
        }
      },
      filter: (node) => !(isElement(node) && leftOut.some((name) => node.classList.contains(name))),
    })
  } finally {
    for (const element of marked) {
      element.removeAttribute(ONE_LINE)
    }
  }
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((value) => (value === null ? reject(new Error('Could not encode the screenshot')) : resolve(value)), 'image/png'),
  )
  return { blob, width: canvas.width, height: canvas.height, pixelRatio }
}

/** The inset shadows of a `box-shadow` list. */
function insetShadows(value: string): string {
  const inset = value.split(/,(?![^(]*\))/).filter((shadow) => shadow.includes('inset'))
  return inset.length > 0 ? inset.join(',') : 'none'
}

/** Captures the screen and downloads it. */
export async function downloadScreenshot(deviceId: string, options: ScreenshotOptions): Promise<void> {
  const { blob } = await captureScreen(options)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = screenshotFileName(deviceId)
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Marks the text that fits on one line, so the copy keeps it on one. The copy lays text out again at the CSS size,
 * and the phone is drawn zoomed, where glyphs can round narrower (Chrome on Linux): a label that just fits on screen
 * would wrap in the screenshot.
 */
function markOneLineText(screen: HTMLElement): Element[] {
  const marked: Element[] = []
  const visit = (root: Element) => {
    for (const element of root.querySelectorAll('*')) {
      if (element.tagName === 'IFRAME') {
        const inner = (element as HTMLIFrameElement).contentDocument?.documentElement
        if (inner) {
          visit(inner)
        }
        continue
      }
      const text = [...element.childNodes].some((child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim())
      if (!text) {
        continue
      }
      const range = element.ownerDocument.createRange()
      range.selectNodeContents(element)
      const rects = [...range.getClientRects()].filter((rect) => rect.width > 0)
      // One line when the boxes start within half a box of each other: an inline child in another font sits a little
      // apart, and with a tight line height the next line's boxes overlap this one's.
      const tops = rects.map((rect) => rect.top)
      if (rects.length > 0 && Math.max(...tops) - Math.min(...tops) < Math.min(...rects.map((rect) => rect.height)) / 2) {
        element.setAttribute(ONE_LINE, '')
        marked.push(element)
      }
    }
  }
  visit(screen)
  return marked
}

function isElement(node: Node): node is HTMLElement {
  return node.nodeType === Node.ELEMENT_NODE && 'style' in node
}
