import type { CSSProperties, ReactNode } from 'react'
import { insets, platform, useSimState } from 'web-sim/runtime'

type IconSource = string | { uri?: string; default?: string } | null | undefined

type TabOptions = {
  title?: string
  badgeValue?: string
  icon?: { src?: IconSource; renderingMode?: 'template' | 'original' }
  selectedIcon?: { src?: IconSource; renderingMode?: 'template' | 'original' }
  backgroundColor?: string
  indicatorColor?: string
  labelStyle?: { color?: string; fontSize?: number; fontWeight?: string; fontFamily?: string }
  selectedLabelStyle?: { color?: string; fontSize?: number; fontWeight?: string }
  badgeBackgroundColor?: string
  badgeTextColor?: string
}

type Props = {
  tabs: { name: string; options: TabOptions; contentRenderer: () => ReactNode }[]
  focusedIndex: number
  tintColor?: string
  onTabChange: (event: { selectedKey: string; provenance: number; isNativeAction: boolean }) => void
}

/**
 * `NativeTabs` as the simulated platform draws it: iOS's floating tab bar, or Android's Material navigation bar.
 * expo-router's own web view is a tab strip across the top, as a website would have.
 *
 * Every tab stays laid out at full size, and the ones not selected are only hidden, as a tab bar controller's
 * screens are: they keep their frames, onLayout and running animations. With display: none they would have no
 * layout, and Reanimated's web entering animations, which never end there, pin their views at 0×0 when they time
 * out, so a screen first shown later (the default template's welcome logo) drew in the wrong place.
 */
export function NativeTabsView(props: Props) {
  const { tabs, focusedIndex } = props
  const { appAppearance: appearance } = useSimState()
  const dark = appearance === 'dark'
  const current = tabs[focusedIndex]?.options ?? {}
  const select = (name: string) => props.onTabChange({ selectedKey: name, provenance: 0, isNativeAction: true })
  const { bottom, left, right } = insets()
  const isIos = platform() === 'ios'

  return (
    <div style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        {tabs.map((tab, index) => {
          const selected = index === focusedIndex
          return (
            <div
              key={tab.name}
              aria-hidden={!selected}
              inert={!selected}
              // Opacity as well as visibility: Reanimated's web entering animations set `visibility: initial` on
              // their views, which would show them through a hidden tab.
              style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', visibility: selected ? 'visible' : 'hidden', opacity: selected ? 1 : 0 }}
            >
              {tab.contentRenderer()}
            </div>
          )
        })}
      </div>
      {isIos ? (
        <IosTabBar {...props} current={current} dark={dark} bottom={bottom} sides={{ left, right }} onSelect={select} />
      ) : (
        <AndroidNavigationBar {...props} current={current} dark={dark} bottom={bottom} sides={{ left, right }} onSelect={select} />
      )}
    </div>
  )
}

type BarProps = Props & {
  current: TabOptions
  dark: boolean
  bottom: number
  sides: { left: number; right: number }
  onSelect: (name: string) => void
}

function IosTabBar({ tabs, focusedIndex, tintColor, current, dark, bottom, sides, onSelect }: BarProps) {
  const active = current.selectedLabelStyle?.color ?? tintColor ?? (dark ? '#ffffff' : '#0a84ff')
  const inactive = current.labelStyle?.color ?? (dark ? 'rgba(255,255,255,0.6)' : 'rgba(0,0,0,0.6)')
  const bar: CSSProperties = {
    position: 'absolute',
    left: 21 + sides.left,
    right: 21 + sides.right,
    bottom: Math.max(bottom - 13, 8),
    height: 62,
    display: 'flex',
    padding: 4,
    gap: 2,
    boxSizing: 'border-box',
    borderRadius: 31,
    background: dark ? 'rgba(40,40,42,0.72)' : 'rgba(255,255,255,0.72)',
    backdropFilter: 'blur(18px) saturate(1.8)',
    WebkitBackdropFilter: 'blur(18px) saturate(1.8)',
    boxShadow: dark
      ? 'inset 0 0 0 0.5px rgba(255,255,255,0.15), 0 8px 24px rgba(0,0,0,0.4)'
      : 'inset 0 0 0 0.5px rgba(0,0,0,0.06), 0 8px 24px rgba(0,0,0,0.12)',
  }
  return (
    <div role="tablist" style={bar}>
      {tabs.map((tab, index) => {
        const selected = index === focusedIndex
        const color = selected ? active : inactive
        return (
          <button
            key={tab.name}
            type="button"
            role="tab"
            aria-selected={selected}
            data-testid={`tab-${tab.name}`}
            onClick={() => onSelect(tab.name)}
            style={{
              ...RESET_BUTTON,
              flex: 1,
              borderRadius: 27,
              background: selected ? (current.indicatorColor ?? (dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.06)')) : 'transparent',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 1,
              color,
              position: 'relative',
            }}
          >
            <TabIcon option={selected ? (tab.options.selectedIcon ?? tab.options.icon) : tab.options.icon} color={color} size={26} />
            <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: 0.1, fontFamily: tab.options.labelStyle?.fontFamily }}>
              {tab.options.title ?? tab.name}
            </span>
            <Badge value={tab.options.badgeValue} options={tab.options} offset={{ top: 4, left: '58%' }} />
          </button>
        )
      })}
    </div>
  )
}

function AndroidNavigationBar({ tabs, focusedIndex, tintColor, current, dark, bottom, sides, onSelect }: BarProps) {
  const active = current.selectedLabelStyle?.color ?? tintColor ?? (dark ? '#e3e2e6' : '#1b1b1f')
  const inactive = current.labelStyle?.color ?? (dark ? '#c4c6d0' : '#44474e')
  const indicator = current.indicatorColor ?? (dark ? '#3e4759' : '#d8e2ff')
  return (
    <div
      role="tablist"
      style={{
        display: 'flex',
        flex: 'none',
        height: 80 + bottom,
        paddingBottom: bottom,
        paddingLeft: sides.left,
        paddingRight: sides.right,
        boxSizing: 'border-box',
        background: current.backgroundColor ?? (dark ? '#1f1f23' : '#f3f3fa'),
      }}
    >
      {tabs.map((tab, index) => {
        const selected = index === focusedIndex
        return (
          <button
            key={tab.name}
            type="button"
            role="tab"
            aria-selected={selected}
            data-testid={`tab-${tab.name}`}
            onClick={() => onSelect(tab.name)}
            style={{ ...RESET_BUTTON, flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4 }}
          >
            <span
              style={{
                width: 64,
                height: 32,
                borderRadius: 16,
                display: 'grid',
                placeItems: 'center',
                position: 'relative',
                background: selected ? indicator : 'transparent',
                transition: 'background 0.2s',
              }}
            >
              <TabIcon option={selected ? (tab.options.selectedIcon ?? tab.options.icon) : tab.options.icon} color={selected ? active : inactive} size={24} />
              <Badge value={tab.options.badgeValue} options={tab.options} offset={{ top: 0, left: '56%' }} />
            </span>
            <span
              style={{
                fontSize: 12,
                fontWeight: selected ? 700 : 500,
                letterSpacing: 0.5,
                color: selected ? active : inactive,
                fontFamily: tab.options.labelStyle?.fontFamily ?? 'Roboto, system-ui, sans-serif',
              }}
            >
              {tab.options.title ?? tab.name}
            </span>
          </button>
        )
      })}
    </div>
  )
}

function iconUrl(source: IconSource): string | null {
  if (typeof source === 'string') {
    return source
  }
  if (source !== null && typeof source === 'object') {
    return source.uri ?? source.default ?? null
  }
  return null
}

/**
 * A template icon is drawn in the label's colour, through the image's alpha, as iOS and Android tint them.
 */
function TabIcon({ option, color, size }: { option: TabOptions['icon']; color: string; size: number }) {
  const url = iconUrl(option?.src)
  if (url === null) {
    return <span style={{ width: size, height: size }} />
  }
  if (option?.renderingMode === 'original') {
    return <img src={url} alt="" width={size} height={size} style={{ objectFit: 'contain' }} />
  }
  const mask = `url("${url}") center / contain no-repeat`
  return <span style={{ width: size, height: size, background: color, WebkitMask: mask, mask }} />
}

function Badge({ value, options, offset }: { value?: string; options: TabOptions; offset: { top: number; left: string } }) {
  if (!value) {
    return null
  }
  const empty = value === ' '
  return (
    <span
      style={{
        position: 'absolute',
        top: offset.top,
        left: offset.left,
        minWidth: empty ? 8 : 16,
        height: empty ? 8 : 16,
        padding: empty ? 0 : '0 4px',
        boxSizing: 'border-box',
        borderRadius: 8,
        background: options.badgeBackgroundColor ?? '#ff3b30',
        color: options.badgeTextColor ?? '#fff',
        fontSize: 11,
        fontWeight: 600,
        lineHeight: '16px',
        textAlign: 'center',
      }}
    >
      {empty ? '' : value}
    </span>
  )
}

const RESET_BUTTON: CSSProperties = {
  border: 0,
  margin: 0,
  padding: 0,
  background: 'transparent',
  font: 'inherit',
  cursor: 'pointer',
  WebkitTapHighlightColor: 'transparent',
}
