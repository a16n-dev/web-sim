'use client'
import { type ColorValue, View, type ViewProps } from 'react-native'

type MeshGradientViewProps = {
  columns?: number
  rows?: number
  points?: number[][]
  colors?: ColorValue[]
  smoothsColors?: boolean
  ignoresSafeArea?: boolean
  mask?: boolean
  resolution?: { x?: number; y?: number }
} & ViewProps

/**
 * An approximation of SwiftUI's `MeshGradient`: each point of the grid is a radial gradient of its colour, fading out
 * over about one cell, layered over the average of the colours. Close enough to read as the same gradient; the exact
 * bilinear blend across cells isn't reproduced.
 */
function meshBackground(columns: number, rows: number, points: number[][], colors: string[]): string {
  const reach = Math.round(Math.max(100 / Math.max(columns - 1, 1), 100 / Math.max(rows - 1, 1)) * 1.1)
  const layers = points.flatMap((point, index) => {
    const color = colors[index]
    if (color === undefined || point.length < 2) {
      return []
    }
    return [`radial-gradient(circle at ${point[0] * 100}% ${point[1] * 100}%, ${color} 0%, transparent ${reach}%)`]
  })
  return layers.join(', ')
}

export default function MeshGradientView({ columns = 0, rows = 0, points = [], colors = [], mask, children, style, ...rest }: MeshGradientViewProps) {
  const strings = colors.filter((color): color is string => typeof color === 'string')
  const base = strings[Math.floor(strings.length / 2)] ?? 'transparent'
  const image = meshBackground(columns, rows, points, strings)
  return (
    <View
      {...rest}
      style={[style, { backgroundColor: mask === true ? undefined : base, experimental_backgroundImage: mask === true ? undefined : image } as never]}
    >
      {children}
    </View>
  )
}
