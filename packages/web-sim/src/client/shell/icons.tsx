// Icons Phosphor doesn't have, drawn on its 256 grid with its bold stroke (24, round caps and joins) so they sit
// beside the Phosphor icons in the toolbar.

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 24, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

function Svg({ size, children, flip = false }: { size: number; children: React.ReactNode; flip?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" aria-hidden style={flip ? { transform: 'scaleX(-1)' } : undefined}>
      {children}
    </svg>
  )
}

/** A phone with an arrow turning over its top corner, like Xcode's Simulator: left turns it counter-clockwise. */
export function RotateDeviceIcon({ direction, size = 16 }: { direction: 'left' | 'right'; size?: number }) {
  return (
    <Svg size={size} flip={direction === 'right'}>
      <rect x="120" y="72" width="112" height="164" rx="20" {...stroke} />
      <path d="M120 32 A80 80 0 0 0 40 112" {...stroke} />
      <polyline points="16 88 40 112 64 88" {...stroke} />
    </Svg>
  )
}

/** A phone with a padlock beside it: the app has locked the orientation. */
export function OrientationLockIcon({ size = 16 }: { size?: number }) {
  return (
    <Svg size={size}>
      <rect x="120" y="72" width="112" height="164" rx="20" {...stroke} />
      <rect x="16" y="104" width="80" height="64" rx="8" {...stroke} />
      <path d="M32 104 V84 a24 24 0 0 1 48 0 V104" {...stroke} />
    </Svg>
  )
}
