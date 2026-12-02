'use client'
import { useState } from 'react'
import { type ColorValue, View, type ViewProps, type ViewStyle } from 'react-native'
import { type SimState, useSimState } from 'web-sim/runtime'

type GlassStyle = 'clear' | 'regular' | 'none'

type GlassViewProps = {
  glassEffectStyle?: GlassStyle | { style: GlassStyle; animate?: boolean; animationDuration?: number }
  tintColor?: ColorValue
  isInteractive?: boolean
  colorScheme?: 'auto' | 'light' | 'dark'
} & ViewProps

/** As `isLiquidGlassAvailable` answers: iOS 26 and later. */
function liquidGlass(state: SimState): boolean {
  return state.device.platform === 'ios' && Number.parseFloat(state.device.osVersion) >= 26
}

/**
 * The look of iOS's liquid glass: what is behind it blurred and saturated, a faint fill, bright edges where light
 * catches the rim, a sheen across the face, and a soft shadow under it.
 */
function glass(style: GlassStyle, dark: boolean, tint: ColorValue | undefined, pressed: boolean): Record<string, unknown> {
  const clear = style === 'clear'
  const rim = dark ? 0.32 : 0.7
  const layers = [
    `linear-gradient(140deg, rgba(255,255,255,${dark ? 0.16 : 0.32}) 0%, rgba(255,255,255,0.04) 38%, rgba(255,255,255,0) 62%, rgba(255,255,255,${dark ? 0.06 : 0.14}) 100%)`,
  ]
  if (typeof tint === 'string') {
    layers.push(`linear-gradient(color-mix(in srgb, ${tint} ${clear ? 30 : 50}%, transparent), color-mix(in srgb, ${tint} ${clear ? 30 : 50}%, transparent))`)
  }
  return {
    backgroundColor: clear ? (dark ? 'rgba(30,30,34,0.12)' : 'rgba(255,255,255,0.08)') : dark ? 'rgba(38,38,42,0.42)' : 'rgba(250,250,252,0.32)',
    experimental_backgroundImage: layers.join(', '),
    backdropFilter: `blur(${clear ? 3 : 16}px) saturate(${clear ? 150 : 190}%) brightness(${pressed ? 1.18 : dark ? 0.96 : 1.06})`,
    boxShadow: [
      `inset 0 1px 1px rgba(255,255,255,${rim})`,
      `inset 0 -1px 1px rgba(255,255,255,${rim * 0.35})`,
      `inset 1px 0 1px rgba(255,255,255,${rim * 0.4})`,
      `inset -1px 0 1px rgba(255,255,255,${rim * 0.4})`,
      `inset 0 0 0 0.5px rgba(255,255,255,${dark ? 0.14 : 0.4})`,
      `0 8px 24px rgba(0,0,0,${dark ? 0.35 : 0.12})`,
    ].join(', '),
    transform: pressed ? [{ scale: 1.03 }] : undefined,
  }
}

export default function GlassView({
  glassEffectStyle = 'regular',
  tintColor,
  isInteractive = false,
  colorScheme = 'auto',
  style,
  onPointerDown,
  onPointerUp,
  onPointerCancel,
  ...props
}: GlassViewProps) {
  const state = useSimState()
  const [pressed, setPressed] = useState(false)
  const config = typeof glassEffectStyle === 'string' ? { style: glassEffectStyle } : glassEffectStyle
  if (!liquidGlass(state) || config.style === 'none') {
    return <View {...props} style={style} onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel} />
  }
  const dark = colorScheme === 'auto' ? state.appAppearance === 'dark' : colorScheme === 'dark'
  const animate = typeof glassEffectStyle === 'object' && glassEffectStyle.animate
  const transition = {
    transitionProperty: 'background-color, backdrop-filter, box-shadow, transform',
    transitionDuration: `${animate ? Math.round((glassEffectStyle.animationDuration ?? 0.35) * 1000) : isInteractive ? 160 : 0}ms`,
  }
  const press = (down: boolean) => {
    if (isInteractive) {
      setPressed(down)
    }
  }
  return (
    <View
      {...props}
      style={[{ ...glass(config.style, dark, tintColor, pressed && isInteractive), ...transition } as ViewStyle, style]}
      onPointerDown={(event) => {
        press(true)
        onPointerDown?.(event)
      }}
      onPointerUp={(event) => {
        press(false)
        onPointerUp?.(event)
      }}
      onPointerCancel={(event) => {
        press(false)
        onPointerCancel?.(event)
      }}
    />
  )
}
