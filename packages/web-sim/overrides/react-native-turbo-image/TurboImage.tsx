'use client'
import { forwardRef, useEffect, useState } from 'react'
import { type ColorValue, View, type ViewStyle } from 'react-native'

type ResizeMode = 'contain' | 'cover' | 'stretch' | 'center'

type Event<T> = { nativeEvent: T }

type TurboImageProps = {
  source: { uri: string; headers?: unknown; cacheKey?: string }
  style?: ViewStyle
  resizeMode?: ResizeMode
  fadeDuration?: number
  rounded?: boolean
  blur?: number
  monochrome?: ColorValue | number
  tint?: ColorValue | number
  onStart?: (event: Event<{ state: 'running' }>) => void
  onSuccess?: (event: Event<{ width: number; height: number; source: string }>) => void
  onFailure?: (event: Event<{ error: string }>) => void
  onCompletion?: (event: Event<{ state: 'completed' | 'cancelled' }>) => void
}

const OBJECT_FIT: Record<ResizeMode, 'contain' | 'cover' | 'fill' | 'none'> = { contain: 'contain', cover: 'cover', stretch: 'fill', center: 'none' }

/**
 * Nuke (iOS) and Coil (Android) in place: an `<img>` that fades in once loaded and reports the same load events.
 * Placeholders (blurhash, thumbhash, a cached image) aren't drawn.
 */
const TurboImageView = forwardRef<View, TurboImageProps>((props, ref) => {
  const { source, style, resizeMode = 'contain', fadeDuration = 0, rounded, blur, monochrome, onStart, onSuccess, onFailure, onCompletion } = props
  const [loaded, setLoaded] = useState(false)
  const uri = source?.uri

  useEffect(() => {
    setLoaded(false)
    if (uri) {
      onStart?.({ nativeEvent: { state: 'running' } })
    }
    // Only a new image starts a new load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri])

  const filters = [blur ? `blur(${blur}px)` : '', monochrome !== undefined && monochrome !== null ? 'grayscale(1)' : ''].filter(Boolean)
  return (
    <View ref={ref as never} style={[{ overflow: 'hidden' }, style, rounded ? { borderRadius: 9999999 } : null]}>
      {uri ? (
        <img
          key={uri}
          src={uri}
          alt=""
          draggable={false}
          onLoad={(event) => {
            const image = event.currentTarget
            setLoaded(true)
            onSuccess?.({ nativeEvent: { width: image.naturalWidth, height: image.naturalHeight, source: uri } })
            onCompletion?.({ nativeEvent: { state: 'completed' } })
          }}
          onError={() => {
            onFailure?.({ nativeEvent: { error: `Failed to load ${uri}` } })
            onCompletion?.({ nativeEvent: { state: 'completed' } })
          }}
          style={{
            position: 'absolute', top: 0, left: 0,
            width: '100%',
            height: '100%',
            objectFit: OBJECT_FIT[resizeMode],
            opacity: loaded || fadeDuration === 0 ? 1 : 0,
            transition: fadeDuration > 0 ? `opacity ${fadeDuration}ms` : undefined,
            filter: filters.length > 0 ? filters.join(' ') : undefined,
            pointerEvents: 'none',
          }}
        />
      ) : null}
    </View>
  )
})

const prefetched = new Map<string, HTMLImageElement>()

const TurboImage = Object.assign(TurboImageView, {
  prefetch: async (sources: { uri: string }[]) => {
    for (const { uri } of sources) {
      const image = new Image()
      image.src = uri
      prefetched.set(uri, image)
    }
    return true
  },
  dispose: async (sources: { uri: string }[]) => {
    for (const { uri } of sources) {
      prefetched.delete(uri)
    }
  },
  clearMemoryCache: async () => {
    prefetched.clear()
  },
  clearDiskCache: async () => {},
})

export default TurboImage
