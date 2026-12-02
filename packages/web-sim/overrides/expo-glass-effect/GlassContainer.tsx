'use client'
import { View, type ViewProps } from 'react-native'

/**
 * Groups glass views. On iOS nearby glass shapes melt into each other; here they stay separate, each drawn as glass.
 */
export default function GlassContainer({ spacing: _spacing, ...props }: ViewProps & { spacing?: number }) {
  return <View {...props} />
}
