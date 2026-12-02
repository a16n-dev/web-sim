import { useEffect, useLayoutEffect, useRef } from 'react'
// Compiled in react-native-web's `dist/exports/RefreshControl`, where this is its own View.
// @ts-ignore
import View from '../View'

type RefreshControlProps = {
  refreshing: boolean
  onRefresh?: () => void
  enabled?: boolean
  tintColor?: unknown
  title?: string
  titleColor?: unknown
  colors?: unknown
  progressBackgroundColor?: unknown
  progressViewOffset?: number
  size?: unknown
  [prop: string]: unknown
}

/**
 * The scroll view's parent, as in react-native-web, marked for the app frame's drag scrolling
 * (`src/client/app/touch.ts`), which draws the spinner and calls `onRefresh` when the list is pulled far enough. It
 * hears `refreshing` change from the `websimrefreshing` event, and asks for a refresh with `websimrefresh`.
 */
export default function RefreshControl(props: RefreshControlProps) {
  const { colors, enabled, onRefresh, progressBackgroundColor, progressViewOffset, refreshing, size, tintColor, title, titleColor, dataSet, ...rest } =
    props
  const ref = useRef<HTMLElement | null>(null)
  const onRefreshRef = useRef(onRefresh)
  onRefreshRef.current = onRefresh

  useEffect(() => {
    const node = ref.current
    const refresh = () => onRefreshRef.current?.()
    node?.addEventListener('websimrefresh', refresh)
    return () => node?.removeEventListener('websimrefresh', refresh)
  }, [])

  useLayoutEffect(() => {
    ref.current?.dispatchEvent(new CustomEvent('websimrefreshing', { bubbles: true }))
  }, [refreshing])

  return (
    <View
      {...rest}
      ref={ref}
      dataSet={{
        ...(dataSet as object | undefined),
        webSimRefresh: enabled === false ? 'disabled' : 'enabled',
        webSimRefreshing: refreshing ? 'true' : 'false',
        webSimRefreshTint: typeof tintColor === 'string' ? tintColor : undefined,
        webSimRefreshTitle: typeof title === 'string' && title !== '' ? title : undefined,
        webSimRefreshTitleColor: typeof titleColor === 'string' ? titleColor : undefined,
      }}
    />
  )
}
