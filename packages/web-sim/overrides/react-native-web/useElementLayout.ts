// @ts-nocheck: compiled in react-native-web's place, against its untyped modules.
import UIManager from '../../exports/UIManager'
import canUseDOM from '../canUseDom'
import useLayoutEffect from '../useLayoutEffect'

/**
 * react-native-web's `onLayout`, made to fire when React Native's does: whenever a view's frame (its position in its
 * parent, and its size) changes, and once when it mounts. react-native-web listens only for resizes, so a view that
 * moves without changing size (a tab pushed along when another tab appears, a row when the one above it grows)
 * never reports its new `x` and `y`, and a view of zero size never reports at all.
 *
 * A ResizeObserver still catches resizes. Anything else that can move a view (nodes added or removed, text, classes
 * and inline styles changing) schedules one check, on the next frame, of every view with `onLayout`; each reports
 * only if its frame differs from the last it reported.
 */
const DOM_LAYOUT_HANDLER_NAME = '__reactLayoutHandler'

type Frame = { x: number; y: number; width: number; height: number }

const frames = new WeakMap<Element, Frame>()
const observed = new Set<Element>()
let resizeObserver: ResizeObserver | null = null
let mutationObserver: MutationObserver | null = null
let scheduled = false

function report(node: Element) {
  const onLayout = node[DOM_LAYOUT_HANDLER_NAME]
  if (typeof onLayout !== 'function') {
    return
  }
  UIManager.measure(node, (x: number, y: number, width: number, height: number, left: number, top: number) => {
    const last = frames.get(node)
    if (last !== undefined && last.x === x && last.y === y && last.width === width && last.height === height) {
      return
    }
    frames.set(node, { x, y, width, height })
    const event = { nativeEvent: { layout: { x, y, width, height, left, top } }, timeStamp: Date.now() }
    Object.defineProperty(event.nativeEvent, 'target', { enumerable: true, get: () => node })
    // React Native gives layout events the view as `target`; react-native-web only sets `nativeEvent.target`.
    Object.defineProperty(event, 'target', { enumerable: true, get: () => node })
    onLayout(event)
  })
}

function checkAll() {
  scheduled = false
  for (const node of observed) {
    if (node.isConnected) {
      report(node)
    }
  }
}

function schedule() {
  if (!scheduled) {
    scheduled = true
    requestAnimationFrame(checkAll)
  }
}

function start(): ResizeObserver | null {
  if (!canUseDOM || typeof window.ResizeObserver === 'undefined') {
    return null
  }
  if (resizeObserver === null) {
    resizeObserver = new window.ResizeObserver((entries) => {
      for (const entry of entries) {
        report(entry.target)
      }
    })
    mutationObserver = new MutationObserver(schedule)
    mutationObserver.observe(document.documentElement, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['style', 'class'],
    })
    window.addEventListener('resize', schedule)
  }
  return resizeObserver
}

export default function useElementLayout(ref, onLayout) {
  const observer = start()
  useLayoutEffect(() => {
    const node = ref.current
    if (node != null) {
      node[DOM_LAYOUT_HANDLER_NAME] = onLayout
    }
  }, [ref, onLayout])

  // Observing is done in a separate effect to avoid this effect running when 'onLayout' changes.
  useLayoutEffect(() => {
    const node = ref.current
    if (node != null && observer != null) {
      if (typeof node[DOM_LAYOUT_HANDLER_NAME] === 'function') {
        observer.observe(node)
        observed.add(node)
        // A view of zero size gets no first resize; this reports it as mounted.
        schedule()
      } else {
        observer.unobserve(node)
        observed.delete(node)
      }
    }
    return () => {
      if (node != null && observer != null) {
        observer.unobserve(node)
        observed.delete(node)
        frames.delete(node)
      }
    }
  }, [ref, observer])
}
