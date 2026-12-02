'use client'
import { Children, forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react'
import { type LayoutChangeEvent, View, type ViewStyle } from 'react-native'

type ScrollState = 'idle' | 'dragging' | 'settling'

type Props = {
  children?: ReactNode
  style?: ViewStyle
  initialPage?: number
  scrollEnabled?: boolean
  orientation?: 'horizontal' | 'vertical'
  layoutDirection?: 'ltr' | 'rtl'
  pageMargin?: number
  onPageScroll?: (event: { nativeEvent: { position: number; offset: number } }) => void
  onPageSelected?: (event: { nativeEvent: { position: number } }) => void
  onPageScrollStateChanged?: (event: { nativeEvent: { pageScrollState: ScrollState } }) => void
}

export type PagerHandle = {
  setPage(page: number): void
  setPageWithoutAnimation(page: number): void
  setScrollEnabledImperatively(enabled: boolean): void
}

/** How far a drag goes before it is a page swipe, and not a press or a vertical scroll. */
const SLOP = 8
/** A release this fast (px/ms) turns the page even short of halfway. */
const FLING = 0.4
const SETTLE_MS = 300

const easeOut = (t: number) => 1 - (1 - t) ** 3

/**
 * The pager's native view: the pages in a row, one page wide each, moved by a transform. A drag along the pager's
 * axis follows the pointer and settles on the nearest page, or the next one when flung; the events carry the same
 * `position` and `offset` as on a device.
 */
const PagerViewNativeComponent = forwardRef<PagerHandle, Props>(function PagerViewNativeComponent(props, ref) {
  const { children, style, initialPage = 0, scrollEnabled = true, orientation = 'horizontal', pageMargin = 0 } = props
  const vertical = orientation === 'vertical'
  const count = Children.count(children)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const pageLength = (vertical ? size.height : size.width) + pageMargin
  const track = useRef<HTMLElement | null>(null)
  const container = useRef<HTMLElement | null>(null)
  const state = useRef({ position: initialPage, selected: initialPage, enabled: scrollEnabled, scroll: 'idle' as ScrollState, frame: 0 })
  const propsRef = useRef(props)
  propsRef.current = props

  useEffect(() => {
    state.current.enabled = scrollEnabled
  }, [scrollEnabled])

  const setScrollState = (next: ScrollState) => {
    if (state.current.scroll !== next) {
      state.current.scroll = next
      propsRef.current.onPageScrollStateChanged?.({ nativeEvent: { pageScrollState: next } })
    }
  }

  /** Moves the row to a fractional page and reports it. */
  const moveTo = useCallback(
    (position: number) => {
      state.current.position = position
      const node = track.current
      if (node !== null) {
        const distance = -position * pageLength
        node.style.transform = vertical ? `translateY(${distance}px)` : `translateX(${distance}px)`
      }
      const page = Math.floor(position + 1e-6)
      propsRef.current.onPageScroll?.({ nativeEvent: { position: page, offset: Math.max(0, position - page) } })
    },
    [pageLength, vertical],
  )

  const select = (page: number) => {
    if (state.current.selected !== page) {
      state.current.selected = page
      propsRef.current.onPageSelected?.({ nativeEvent: { position: page } })
    }
  }

  const settle = useCallback(
    (target: number, animated: boolean) => {
      const page = Math.max(0, Math.min(count - 1, target))
      cancelAnimationFrame(state.current.frame)
      const from = state.current.position
      if (!animated || from === page) {
        moveTo(page)
        select(page)
        setScrollState('idle')
        return
      }
      setScrollState('settling')
      // Like ViewPager2, the new page is selected as the pager starts settling on it.
      select(page)
      const start = performance.now()
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / SETTLE_MS)
        moveTo(from + (page - from) * easeOut(t))
        if (t < 1) {
          state.current.frame = requestAnimationFrame(step)
        } else {
          setScrollState('idle')
        }
      }
      state.current.frame = requestAnimationFrame(step)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [count, moveTo],
  )

  useImperativeHandle(ref, () => ({
    setPage: (page) => settle(page, true),
    setPageWithoutAnimation: (page) => settle(page, false),
    setScrollEnabledImperatively: (enabled) => {
      state.current.enabled = enabled
    },
  }))

  // Keeps the current page in place when the pager is laid out or resized.
  useEffect(() => {
    if (pageLength > 0) {
      moveTo(state.current.position)
    }
  }, [pageLength, moveTo])

  useEffect(() => {
    const node = container.current
    if (node === null || pageLength <= 0) {
      return
    }
    let drag: { id: number; x: number; y: number; from: number; active: boolean; samples: { t: number; d: number }[] } | null = null
    const along = (event: PointerEvent) => (vertical ? event.clientY : event.clientX)
    const across = (event: PointerEvent) => (vertical ? event.clientX : event.clientY)

    const onDown = (event: PointerEvent) => {
      if (!state.current.enabled || event.button !== 0 || drag !== null) {
        return
      }
      drag = { id: event.pointerId, x: along(event), y: across(event), from: state.current.position, active: false, samples: [] }
    }
    const onMove = (event: PointerEvent) => {
      if (drag === null || event.pointerId !== drag.id) {
        return
      }
      const delta = along(event) - drag.x
      if (!drag.active) {
        if (Math.abs(across(event) - drag.y) > SLOP) {
          drag = null
          return
        }
        if (Math.abs(delta) < SLOP) {
          return
        }
        drag.active = true
        cancelAnimationFrame(state.current.frame)
        drag.from = state.current.position
        node.setPointerCapture(event.pointerId)
        setScrollState('dragging')
      }
      event.preventDefault()
      event.stopPropagation()
      drag.samples.push({ t: event.timeStamp, d: delta })
      drag.samples = drag.samples.filter((sample) => event.timeStamp - sample.t < 100)
      const raw = drag.from - delta / pageLength
      // Past the first and last page the pager resists, as overdrag does.
      const position = raw < 0 ? raw / 3 : raw > count - 1 ? count - 1 + (raw - (count - 1)) / 3 : raw
      moveTo(position)
    }
    const onUp = (event: PointerEvent) => {
      if (drag === null || event.pointerId !== drag.id) {
        return
      }
      const { active, samples, from } = drag
      drag = null
      if (!active) {
        return
      }
      const first = samples[0]
      const last = samples[samples.length - 1]
      const velocity = first !== undefined && last !== undefined && last.t > first.t ? (last.d - first.d) / (last.t - first.t) : 0
      const position = state.current.position
      let target = Math.round(position)
      if (Math.abs(velocity) > FLING) {
        target = velocity < 0 ? Math.floor(position) + 1 : Math.ceil(position) - 1
      }
      // A swipe turns at most one page from where it started.
      settle(Math.max(Math.round(from) - 1, Math.min(Math.round(from) + 1, target)), true)
    }
    // A click that ends a swipe is not a press on the page.
    const onClick = (event: MouseEvent) => {
      if (state.current.scroll !== 'idle') {
        event.stopPropagation()
        event.preventDefault()
      }
    }
    node.addEventListener('pointerdown', onDown, true)
    node.addEventListener('pointermove', onMove, true)
    node.addEventListener('pointerup', onUp, true)
    node.addEventListener('pointercancel', onUp, true)
    node.addEventListener('click', onClick, true)
    return () => {
      node.removeEventListener('pointerdown', onDown, true)
      node.removeEventListener('pointermove', onMove, true)
      node.removeEventListener('pointerup', onUp, true)
      node.removeEventListener('pointercancel', onUp, true)
      node.removeEventListener('click', onClick, true)
    }
  }, [pageLength, vertical, count, moveTo, settle])

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout
    setSize((previous) => (previous.width === width && previous.height === height ? previous : { width, height }))
  }

  return (
    <View ref={container as never} style={[{ overflow: 'hidden' }, style]} onLayout={onLayout}>
      <View
        ref={track as never}
        style={{
          flexDirection: vertical ? 'column' : 'row',
          position: 'absolute',
          top: 0,
          left: 0,
          width: vertical ? size.width : pageLength * count,
          height: vertical ? pageLength * count : size.height,
        }}
      >
        {Children.map(children, (child) => (
          <View
            style={{
              width: size.width,
              height: size.height,
              marginRight: vertical ? 0 : pageMargin,
              marginBottom: vertical ? pageMargin : 0,
            }}
          >
            {child}
          </View>
        ))}
      </View>
    </View>
  )
})

export default PagerViewNativeComponent

export const Commands = {
  setPage: (view: PagerHandle | null, page: number) => view?.setPage(page),
  setPageWithoutAnimation: (view: PagerHandle | null, page: number) => view?.setPageWithoutAnimation(page),
  setScrollEnabledImperatively: (view: PagerHandle | null, enabled: boolean) => view?.setScrollEnabledImperatively(enabled),
}
