import type { CSSProperties, Ref } from 'react'
import type { Device, Orientation } from '../../devices/types.ts'
import type { StatusBarItems } from '../../plugin/types.ts'

/**
 * The system UI the OS draws over every app: the status bar, the cutout, and the home indicator or navigation bar.
 * It sits over the app's frame and takes no presses, except the navigation bar's buttons.
 */
export function SystemBars({
  device,
  orientation,
  screen,
  content,
  navigationContent = content,
  navigationHidden = false,
  homeIndicator,
  statusBarHidden,
  statusBarRef,
  statusAdaptive = false,
  items = {},
  time,
  onBack,
}: {
  device: Device
  orientation: Orientation
  screen: { width: number; height: number }
  /** The colour of the status bar's and home indicator's content. */
  content: 'light' | 'dark'
  /** Android lets the app colour the navigation bar apart from the status bar. */
  navigationContent?: 'light' | 'dark'
  navigationHidden?: boolean
  /**
   * iOS's home indicator: hidden (it fades out) while auto-hidden, its colour from the content under it, and the
   * element, for reading that content.
   */
  homeIndicator?: { hidden: boolean; content: 'light' | 'dark' | null; ref?: Ref<HTMLDivElement> }
  statusBarHidden: boolean
  /** The status bar's element, for reading the content under it. */
  statusBarRef?: Ref<HTMLDivElement>
  /** The status bar follows the content under it (iOS's default style), so its colour eases as that changes. */
  statusAdaptive?: boolean
  /** What plugins put in the status bar: the battery, the connection. */
  items?: StatusBarItems
  /** The phone's time, as the status bar shows it. */
  time: string
  onBack: () => void
}) {
  const color = content === 'light' ? '#ffffff' : '#000000'
  const showStatusBar = !statusBarHidden && orientation === 'portrait'
  return (
    <div className="ws-system" data-adaptive={statusAdaptive ? '' : undefined} style={{ color }}>
      {showStatusBar &&
        (device.platform === 'ios' ? (
          <IosStatusBar ref={statusBarRef} device={device} screen={screen} items={items} time={time} />
        ) : (
          <AndroidStatusBar device={device} items={items} time={time} />
        ))}
      <Cutout device={device} orientation={orientation} screen={screen} />
      {!navigationHidden && (
        <Navigation
          device={device}
          orientation={orientation}
          color={navigationContent === 'light' ? '#ffffff' : '#000000'}
          homeIndicator={homeIndicator}
          onBack={onBack}
        />
      )}
    </div>
  )
}

/**
 * Where iOS 26 puts the status bar, measured from Xcode's Simulator at 3x (iPhone 17, 17 Pro Max and 17e on iOS 27,
 * whose bar is iOS 26's). The time and the icons sit a fixed distance (`time`, `icons`) either side of the screen's
 * middle, centred `y` below the Dynamic Island's middle, or `y` from the top beside a notch. The Max phones draw the icons
 * 10% larger and the time 5%; the notch phones 5% smaller and higher. `gap` is between icons; `timeY`, `barsY` and
 * `batteryY` nudge each one onto the measured spot.
 */
type IosBarsLayout = {
  timeScale: number
  scale: number
  time: number
  icons: number
  gap: number
  timeY: number
  barsY: number
  batteryY: number
  y: number
}

const IOS_BARS: Record<'island' | 'islandMax' | 'notch', IosBarsLayout> = {
  island: { timeScale: 1, scale: 1, time: 128, icons: 126, gap: 7.67, y: 2.83, timeY: 0.67, barsY: 0.67, batteryY: -0.33 },
  islandMax: { timeScale: 1.05, scale: 1.1, time: 129.67, icons: 128, gap: 8.4, y: 2.83, timeY: 0.7, barsY: 0.2, batteryY: -0.35 },
  notch: { timeScale: 0.95, scale: 0.95, time: 132.33, icons: 129.5, gap: 6.4, y: 26, timeY: 0.33, barsY: -0.33, batteryY: 0.5 },
}

function IosStatusBar({
  ref,
  device,
  screen,
  items,
  time,
}: {
  ref?: Ref<HTMLDivElement>
  device: Device
  screen: { width: number }
  items: StatusBarItems
  time: string
}) {
  const { cutout } = device
  if (cutout.kind !== 'island' && cutout.kind !== 'notch') {
    // A device with no cutout has the classic 20-point bar: time in the middle.
    return (
      <div ref={ref} className="ws-status ws-status-classic" style={{ height: device.statusBarHeight }}>
        <span className="ws-status-side">
          <Connection items={items} scale={0.72} platform="ios" />
        </span>
        <span className="ws-status-time ws-ios-time" style={{ fontSize: 12.5 }}>{time}</span>
        <span className="ws-status-side ws-status-right">
          <IosBattery scale={0.75} battery={items.battery} />
        </span>
      </div>
    )
  }
  const bars = cutout.kind === 'notch' ? IOS_BARS.notch : screen.width >= 430 ? IOS_BARS.islandMax : IOS_BARS.island
  const { scale } = bars
  const centerY = cutout.kind === 'island' ? cutout.top + cutout.height / 2 + bars.y : bars.y
  const nudges = { '--ws-bars-y': `${bars.barsY}px`, '--ws-battery-y': `${bars.batteryY}px` } as CSSProperties
  const middle = screen.width / 2
  // On a narrow resizable screen, keep each cluster off the screen's edge.
  const left = Math.max(middle - bars.time, 30 * scale)
  const right = Math.min(middle + bars.icons, screen.width - 50 * scale)
  return (
    <div ref={ref} className="ws-status ws-status-ios" style={{ height: device.statusBarHeight }}>
      <span className="ws-status-cluster" style={{ left, top: centerY }}>
        <span className="ws-status-time ws-ios-time" style={{ fontSize: 17.8 * bars.timeScale, transform: `translateY(${bars.timeY}px)` }}>{time}</span>
      </span>
      <span className="ws-status-cluster" style={{ left: right, top: centerY, gap: bars.gap, ...nudges }}>
        <Connection items={items} scale={scale} platform="ios" />
        <IosBattery scale={scale} battery={items.battery} />
      </span>
    </div>
  )
}

function AndroidStatusBar({ device, items, time }: { device: Device; items: StatusBarItems; time: string }) {
  const centerY = device.cutout.kind === 'punch-hole' ? device.cutout.top + device.cutout.diameter / 2 : device.statusBarHeight / 2
  return (
    <div className="ws-status ws-status-android" style={{ height: device.statusBarHeight }}>
      <span className="ws-android-row" style={{ top: centerY - 10 }}>
        <span className="ws-status-time ws-android-time">{time}</span>
        <span className="ws-status-side" style={{ gap: 4 }}>
          <Connection items={items} size={13} platform="android" />
          <Battery size={13} battery={items.battery} />
        </span>
      </span>
    </div>
  )
}

function Cutout({ device, orientation, screen }: { device: Device; orientation: Orientation; screen: { width: number; height: number } }) {
  const { cutout } = device
  const turned = orientation === 'landscape'
  if (cutout.kind === 'island' || cutout.kind === 'notch') {
    const top = cutout.kind === 'island' ? cutout.top : 0
    const style: CSSProperties = turned
      ? { left: top, top: (screen.height - cutout.width) / 2, width: cutout.height, height: cutout.width }
      : { top, left: (screen.width - cutout.width) / 2, width: cutout.width, height: cutout.height }
    return (
      <div
        className={cutout.kind === 'island' ? 'ws-island' : turned ? 'ws-notch ws-notch-turned' : 'ws-notch'}
        style={{ ...style, borderRadius: cutout.kind === 'island' ? Math.min(cutout.width, cutout.height) / 2 : undefined }}
      />
    )
  }
  if (cutout.kind === 'punch-hole') {
    const style: CSSProperties = turned
      ? { left: cutout.top, top: (screen.height - cutout.diameter) / 2 }
      : { top: cutout.top, left: (screen.width - cutout.diameter) / 2 }
    return <div className="ws-punch-hole" style={{ ...style, width: cutout.diameter, height: cutout.diameter }} />
  }
  return null
}

function Navigation({
  device,
  orientation,
  color,
  homeIndicator,
  onBack,
}: {
  device: Device
  orientation: Orientation
  color: string
  homeIndicator?: { hidden: boolean; content: 'light' | 'dark' | null; ref?: Ref<HTMLDivElement> }
  onBack: () => void
}) {
  switch (device.navigation) {
    case 'home-indicator': {
      const content = homeIndicator?.content
      return (
        <div
          ref={homeIndicator?.ref}
          className="ws-home-indicator"
          data-hidden={homeIndicator?.hidden ? '' : undefined}
          style={{ background: content == null ? color : content === 'light' ? '#ffffff' : '#000000', width: orientation === 'portrait' ? 139 : 200 }}
        />
      )
    }
    case 'gesture':
      return <div className="ws-gesture-bar" style={{ background: color }} />
    case 'three-button':
      return (
        <div className={`ws-nav-buttons ws-nav-${orientation}`} style={{ height: orientation === 'portrait' ? device.insets.portrait.bottom : undefined, width: orientation === 'landscape' ? device.insets.landscape.right : undefined }}>
          <button type="button" className="ws-nav-button" onClick={onBack} aria-label="Back">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor"><path d="M14 2.5v13L3.5 9z" /></svg>
          </button>
          <button type="button" className="ws-nav-button" aria-label="Home">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="9" cy="9" r="6.5" /></svg>
          </button>
          <button type="button" className="ws-nav-button" aria-label="Recents">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="12" height="12" rx="2" /></svg>
          </button>
        </div>
      )
    default:
      return null
  }
}

/**
 * Signal bars and Wi-Fi, as the connection is: airplane mode replaces the bars; cellular shows its generation
 * where Wi-Fi would be; no connection dims the bars. iOS draws them at `scale` (1 is a 402-point iPhone);
 * Android at `size` points tall, Wi-Fi first.
 */
function Connection(props: { items: StatusBarItems } & ({ platform: 'ios'; scale: number } | { platform: 'android'; size: number })) {
  const { items } = props
  const connection = items.connection ?? 'wifi'
  if (props.platform === 'ios') {
    const { scale } = props
    return (
      <>
        {items.airplaneMode ? <Airplane size={15 * scale} /> : <IosSignal scale={scale} dim={connection === 'none'} />}
        {connection === 'wifi' ? (
          <IosWifi scale={scale} />
        ) : connection === 'cellular' && !items.airplaneMode ? (
          <span className="ws-status-generation ws-ios-time" style={{ fontSize: 15 * scale }}>5G</span>
        ) : null}
      </>
    )
  }
  const { size } = props
  return (
    <>
      {connection === 'wifi' ? <Wifi size={size} /> : connection === 'cellular' && !items.airplaneMode ? <span className="ws-status-generation" style={{ fontSize: size * 0.95 }}>5G</span> : null}
      {items.airplaneMode ? <Airplane size={size * 1.2} /> : <Signal size={size} dim={connection === 'none'} />}
    </>
  )
}

function Airplane({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z" />
    </svg>
  )
}

/** The empty part of iOS's bars, arcs and battery: the content colour, faint. */
const IOS_EMPTY = 0.25
const IOS_BATTERY_EMPTY = 0.3

/** iOS's four rounded bars, rising to the height of the time's digits. */
function IosSignal({ scale, dim = false }: { scale: number; dim?: boolean }) {
  const heights = [6.67, 8.67, 11.33, 13.67]
  return (
    <svg width={20.6 * scale} height={13.67 * scale} viewBox="0 0 20.6 13.67" fill="currentColor" aria-hidden opacity={dim ? IOS_EMPTY : 1} className="ws-ios-signal" style={{ marginRight: 0.33 * scale }}>
      {heights.map((h, i) => (
        <rect key={i} x={i * 5.75} y={13.67 - h} width="3.35" height={h} rx="1.5" />
      ))}
    </svg>
  )
}

/** iOS's Wi-Fi: a rounded wedge and two thick arcs around the same point, a quarter-turn wide. */
function IosWifi({ scale }: { scale: number }) {
  const cx = 9.6
  const cy = 13.45
  const arc = (r: number) => {
    const d = r * Math.SQRT1_2
    return `M${cx - d} ${cy - d}A${r} ${r} 0 0 1 ${cx + d} ${cy - d}`
  }
  const w = 3.35 * Math.SQRT1_2
  return (
    <svg width={19.2 * scale} height={14.3 * scale} viewBox="0 0 19.2 14.3" aria-hidden fill="none" stroke="currentColor" strokeLinecap="round">
      <path d={arc(11.6)} strokeWidth="2.55" />
      <path d={arc(7.1)} strokeWidth="2.55" />
      <path
        d={`M${cx} ${cy}L${cx - w} ${cy - w}A3.35 3.35 0 0 1 ${cx + w} ${cy - w}Z`}
        fill="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/**
 * iOS 26's battery: a solid rounded body, its level filled in from the left and the rest faint. Red at 20% and below,
 * yellow in Low Power Mode, green while charging, when a bolt is cut into it.
 */
function IosBattery({ scale, battery }: { scale: number; battery?: StatusBarItems['battery'] }) {
  const level = Math.min(1, Math.max(0, battery?.level ?? 1))
  const charging = battery?.charging ?? false
  const color = charging ? '#34c759' : battery?.lowPower ? '#ffcc00' : level <= 0.2 ? '#ff383c' : 'currentColor'
  const id = `ws-battery-${charging ? 'c' : 'n'}`
  const body = 'M4.4 0h17.53a4.4 4.4 0 0 1 4.4 4.4v4.87a4.4 4.4 0 0 1-4.4 4.4H4.4A4.4 4.4 0 0 1 0 9.27V4.4A4.4 4.4 0 0 1 4.4 0Z'
  const bolt = 'M15 .4 8.4 8.2h4.3l-1.2 5.4 6.8-7.9H14Z'
  return (
    <svg width={29 * scale} height={13.67 * scale} viewBox="0 0 29 13.67" aria-hidden overflow="visible" className="ws-ios-battery" style={{ marginLeft: 0.33 * scale }}>
      <defs>
        <clipPath id={`${id}-body`}>
          <path d={body} />
        </clipPath>
        {charging && (
          <mask id={`${id}-cut`} maskUnits="userSpaceOnUse" x="-2" y="-2" width="33" height="18">
            <rect x="-2" y="-2" width="33" height="18" fill="#fff" />
            <path d={bolt} fill="#000" stroke="#000" strokeWidth="2.6" strokeLinejoin="round" />
          </mask>
        )}
      </defs>
      <g mask={charging ? `url(#${id}-cut)` : undefined}>
        <path d={body} fill="currentColor" opacity={level >= 1 ? 0 : IOS_BATTERY_EMPTY} />
        <rect x="0" y="0" width={26.33 * level} height="13.67" fill={color} clipPath={`url(#${id}-body)`} />
        <path d="M27 4.33a2 2.5 0 0 1 0 5Z" fill={level >= 1 ? color : 'currentColor'} opacity={level >= 1 ? 1 : IOS_BATTERY_EMPTY} />
      </g>
      {charging && <path d={bolt} fill="currentColor" stroke="currentColor" strokeWidth="0.7" strokeLinejoin="round" />}
    </svg>
  )
}

function Signal({ size, dim = false }: { size: number; dim?: boolean }) {
  return (
    <svg width={size * 1.5} height={size} viewBox="0 0 18 12" fill="currentColor" aria-hidden opacity={dim ? 0.35 : 1}>
      <rect x="0" y="8" width="3" height="4" rx="0.8" />
      <rect x="5" y="5.5" width="3" height="6.5" rx="0.8" />
      <rect x="10" y="3" width="3" height="9" rx="0.8" />
      <rect x="15" y="0" width="3" height="12" rx="0.8" />
    </svg>
  )
}

function Wifi({ size }: { size: number }) {
  return (
    <svg width={size * 1.4} height={size} viewBox="0 0 17 12" fill="currentColor" aria-hidden>
      <path d="M8.5 2.3c2.4 0 4.6.9 6.3 2.5l1.2-1.2A10.5 10.5 0 0 0 8.5.6 10.5 10.5 0 0 0 1 3.6l1.2 1.2a8.8 8.8 0 0 1 6.3-2.5Z" />
      <path d="M8.5 5.6c1.5 0 2.9.6 3.9 1.5l1.2-1.2a7.3 7.3 0 0 0-10.2 0l1.2 1.2c1-1 2.4-1.5 3.9-1.5Z" />
      <path d="M8.5 8.9c.6 0 1.2.2 1.6.6L8.5 11.2 6.9 9.5c.4-.4 1-.6 1.6-.6Z" />
    </svg>
  )
}

/** Android's battery: an upright cell filled to its level, with a bolt while charging. */
function Battery({ size, battery }: { size: number; battery?: StatusBarItems['battery'] }) {
  const level = Math.min(1, Math.max(0, battery?.level ?? 1))
  const charging = battery?.charging ?? false
  const fill = 11.5 * level
  return (
    <svg width={size * 0.6} height={size} viewBox="0 0 8 13" aria-hidden>
      <rect x="2.5" y="0" width="3" height="1.5" rx="0.5" fill="currentColor" opacity={level >= 1 ? 1 : 0.35} />
      <rect x="0" y="1.5" width="8" height="11.5" rx="1.5" fill="currentColor" opacity="0.35" />
      <rect x="0" y={13 - fill} width="8" height={fill} rx="1.5" fill={level <= 0.15 && !charging ? '#ff3b30' : 'currentColor'} />
      {charging && <path d="M4.6 3.5 2 8h2l-.6 3.5L6 7H4z" fill={level > 0.5 ? '#000' : '#fff'} style={{ mixBlendMode: 'difference' }} />}
    </svg>
  )
}
