'use client'
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { View, type ViewStyle } from 'react-native'

type LottieJson = { ip?: number; op?: number; fr?: number }

type LottieViewProps = {
  source?: unknown
  style?: ViewStyle
  webStyle?: ViewStyle
  speed?: number
  loop?: boolean
  autoPlay?: boolean
  onAnimationLoaded?: () => void
  onAnimationFinish?: (isCancelled: boolean) => void
  onAnimationLoop?: () => void
}

/** The animation's length in milliseconds, when the source is Lottie JSON. */
function durationOf(source: unknown, speed: number): number | null {
  if (typeof source !== 'object' || source === null) {
    return null
  }
  const { ip = 0, op, fr } = source as LottieJson
  return op === undefined || fr === undefined || fr <= 0 ? null : ((op - ip) / fr / Math.abs(speed || 1)) * 1000
}

/**
 * Takes the animation's place and keeps its timing, without drawing it: lottie-react-native's web build needs
 * @lottiefiles/dotlottie-react, which apps that ship only to phones don't install. It reports loaded at once and, for
 * JSON sources, finishes (or loops) after the animation's length, so code waiting on `onAnimationFinish` goes on.
 */
export const LottieView = forwardRef<unknown, LottieViewProps>(
  ({ source, style, webStyle, speed = 1, loop = true, autoPlay = false, onAnimationLoaded, onAnimationFinish, onAnimationLoop }, ref) => {
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
    const callbacks = useRef({ onAnimationFinish, onAnimationLoop })
    callbacks.current = { onAnimationFinish, onAnimationLoop }

    const stop = () => {
      if (timer.current !== null) {
        clearTimeout(timer.current)
        timer.current = null
      }
    }
    const play = () => {
      stop()
      const duration = durationOf(source, speed)
      if (duration === null) {
        return
      }
      const tick = () => {
        if (loop) {
          callbacks.current.onAnimationLoop?.()
          timer.current = setTimeout(tick, duration)
        } else {
          timer.current = null
          callbacks.current.onAnimationFinish?.(false)
        }
      }
      timer.current = setTimeout(tick, duration)
    }

    useEffect(() => {
      onAnimationLoaded?.()
      if (autoPlay) {
        play()
      }
      return stop
      // Restarts only for a new animation, as the native view does.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [source])

    useImperativeHandle(ref, () => ({
      play,
      reset: stop,
      pause: () => {
        if (timer.current !== null) {
          stop()
          callbacks.current.onAnimationFinish?.(true)
        }
      },
      resume: play,
    }))

    return <View style={[style, webStyle]} />
  },
)
