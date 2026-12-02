import { useCallback, useEffect, useState } from 'react'
import type { SimHost } from '../../runtime/index.ts'
import { installTooltips } from './tooltips.ts'

/** Space around the phone in its own window, so the frame's shadow shows a little. */
export const POPOUT_PADDING = 16

/**
 * Chromium's Document Picture-in-Picture: an always-on-top window that holds any DOM, like a native simulator's
 * window. Not in TypeScript's DOM types yet.
 */
type DocumentPictureInPicture = {
  requestWindow(options?: {
    width?: number
    height?: number
    disallowReturnToOpener?: boolean
    preferInitialWindowPlacement?: boolean
  }): Promise<Window>
  window: Window | null
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPictureInPicture
  }
}

export type Popout = {
  /** The element the phone renders into while it is popped out. */
  container: HTMLElement
  window: Window
  kind: 'pip' | 'popup'
}

/**
 * Moves the phone into its own window and back. The app's frame reloads on each move, because a frame that changes
 * documents starts over, so `beforeMove` is the moment to remember where the app was.
 */
export function usePopout({
  host,
  size,
  beforeMove,
}: {
  host: SimHost
  /** The window's content size the phone wants now. */
  size: { width: number; height: number }
  beforeMove: () => void
}) {
  const [popout, setPopout] = useState<Popout | null>(null)

  const open = useCallback(async () => {
    if (popout !== null) {
      popout.window.focus()
      return
    }
    const target = popoutTarget(size)
    const view = window.documentPictureInPicture
      ? await window.documentPictureInPicture.requestWindow({ ...target, preferInitialWindowPlacement: true }).catch(() => null)
      : null
    const popup =
      view ??
      window.open(
        '',
        'web-sim-phone',
        `popup,width=${target.width},height=${target.height},left=${Math.round(screen.availWidth - target.width - 40)},top=60`,
      )
    if (popup === null) {
      return
    }
    beforeMove()
    setPopout(preparePopout(popup, view !== null ? 'pip' : 'popup', host))
  }, [popout, size, beforeMove, host])

  const close = useCallback(() => {
    popout?.window.close()
  }, [popout])

  // The window closing (its own close button, the "back to tab" button, or `close`) brings the phone back.
  useEffect(() => {
    if (popout === null) {
      return
    }
    const view = popout.window
    const onClose = () => {
      beforeMove()
      setPopout(null)
    }
    view.addEventListener('pagehide', onClose)
    // A popup outlives the shell's tab, a Picture-in-Picture window doesn't.
    const closeWithShell = () => view.close()
    window.addEventListener('pagehide', closeWithShell)
    return () => {
      view.removeEventListener('pagehide', onClose)
      window.removeEventListener('pagehide', closeWithShell)
    }
  }, [popout, beforeMove])

  // A new device or orientation resizes the window to fit. Chromium lets a Picture-in-Picture window resize only
  // with a user gesture, so the phone also scales to whatever size the window has.
  useEffect(() => {
    if (popout === null) {
      return
    }
    const view = popout.window
    const resizeTo = (target: { width: number; height: number }) => {
      const dw = target.width - view.innerWidth
      const dh = target.height - view.innerHeight
      if (Math.abs(dw) > 1 || Math.abs(dh) > 1) {
        try {
          view.resizeBy(dw, dh)
        } catch {
          // Not allowed without a gesture.
        }
      }
    }
    const target = popoutTarget(size)
    resizeTo(target)
    // Chromium caps a Picture-in-Picture window's size, in one dimension only, which would leave a band of empty
    // stage beside the phone: shrink the other to match.
    const settle = setTimeout(() => {
      const scale = Math.min(view.innerWidth / target.width, view.innerHeight / target.height)
      if (scale < 0.98) {
        resizeTo({ width: Math.round(target.width * scale), height: Math.round(target.height * scale) })
      }
    }, 150)
    return () => clearTimeout(settle)
  }, [popout, size.width, size.height])

  return { popout, open, close }
}

/**
 * The window's content size for a phone this big: actual size, unless the screen is too small for it. Chromium
 * opens a Picture-in-Picture window at most 80% of the screen in each dimension.
 */
function popoutTarget(size: { width: number; height: number }): { width: number; height: number } {
  const full = { width: size.width + POPOUT_PADDING * 2, height: size.height + POPOUT_PADDING * 2 }
  const scale = Math.min(1, (screen.availWidth * 0.8) / full.width, (screen.availHeight * 0.8) / full.height)
  return { width: Math.round(full.width * scale), height: Math.round(full.height * scale) }
}

function preparePopout(view: Window, kind: Popout['kind'], host: SimHost): Popout {
  const document = view.document
  document.title = window.document.title
  // The app finds the simulator on its parent's window, which is now this one.
  view.__webSimHost = host
  view.__webSimShell = window
  for (const attribute of window.document.documentElement.attributes) {
    document.documentElement.setAttribute(attribute.name, attribute.value)
  }
  const stopMirroring = mirrorStyles(window.document, document)
  view.addEventListener('pagehide', stopMirroring)
  document.body.replaceChildren()
  const container = document.createElement('div')
  container.className = 'ws-popout'
  document.body.append(container)
  installTooltips(document)
  return { container, window: view, kind }
}

/**
 * Copies the shell's styles into the other window and keeps them in step: Vite adds and rewrites `<style>` tags
 * as CSS changes.
 */
function mirrorStyles(from: Document, to: Document): () => void {
  let copies: Node[] = []
  const sync = () => {
    for (const copy of copies) {
      copy.parentNode?.removeChild(copy)
    }
    copies = [...from.head.querySelectorAll('style, link[rel="stylesheet"]')].map((node) => {
      const copy = to.importNode(node, true)
      if (copy instanceof to.defaultView!.HTMLLinkElement) {
        // Resolved against the shell's address: the other window's own is about:blank.
        copy.href = (node as HTMLLinkElement).href
      }
      to.head.append(copy)
      return copy
    })
  }
  sync()
  const observer = new MutationObserver(sync)
  observer.observe(from.head, { childList: true, subtree: true, characterData: true })
  return () => observer.disconnect()
}
