import type { CSSProperties } from 'react'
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
  statusBarHidden,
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
  statusBarHidden: boolean
  /** What plugins put in the status bar: the battery, the connection. */
  items?: StatusBarItems
  /** The phone's time, as the status bar shows it. */
  time: string
  onBack: () => void
}) {
  const color = content === 'light' ? '#ffffff' : '#000000'
  const showStatusBar = !statusBarHidden && orientation === 'portrait'
  return (
    <div className="ws-system" style={{ color }}>
      {showStatusBar && (device.platform === 'ios' ? <IosStatusBar device={device} screen={screen} items={items} time={time} /> : <AndroidStatusBar device={device} items={items} time={time} />)}
      <Cutout device={device} orientation={orientation} screen={screen} />
      {!navigationHidden && (
        <Navigation
          device={device}
          orientation={orientation}
          color={navigationContent === 'light' ? '#ffffff' : '#000000'}
          onBack={onBack}
        />
      )}
    </div>
  )
}

function IosStatusBar({ device, screen, items, time }: { device: Device; screen: { width: number }; items: StatusBarItems; time: string }) {
  const island = device.cutout.kind === 'island' ? device.cutout : null
  if (island === null) {
    // A device with no cutout has the classic 20-point bar: time in the middle.
    return (
      <div className="ws-status ws-status-classic" style={{ height: device.statusBarHeight }}>
        <span className="ws-status-side">
          <Connection items={items} size={10} platform="ios" />
        </span>
        <span className="ws-status-time">{time}</span>
        <span className="ws-status-side ws-status-right">
          <Battery size={10} battery={items.battery} />
        </span>
      </div>
    )
  }
  const ear = (screen.width - island.width) / 2
  const centerY = island.top + island.height / 2
  const ears: CSSProperties = { width: ear, top: centerY - 11, height: 22 }
  return (
    <div className="ws-status ws-status-ios" style={{ height: device.statusBarHeight }}>
      <span className="ws-status-ear" style={{ ...ears, left: 0, paddingLeft: 16 }}>
        <span className="ws-status-time ws-ios-time">{time}</span>
      </span>
      <span className="ws-status-ear" style={{ ...ears, right: 0, paddingRight: 16, gap: 6 }}>
        <Connection items={items} size={12} platform="ios" />
        <Battery size={12} battery={items.battery} />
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
          <Battery size={13} vertical battery={items.battery} />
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
        className={cutout.kind === 'island' ? 'ws-island' : 'ws-notch'}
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
  onBack,
}: {
  device: Device
  orientation: Orientation
  color: string
  onBack: () => void
}) {
  switch (device.navigation) {
    case 'home-indicator':
      return <div className="ws-home-indicator" style={{ background: color, width: orientation === 'portrait' ? 139 : 200 }} />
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
 * where Wi-Fi would be; no connection dims the bars.
 */
function Connection({ items, size, platform }: { items: StatusBarItems; size: number; platform: 'ios' | 'android' }) {
  const connection = items.connection ?? 'wifi'
  const bars = items.airplaneMode ? <Airplane size={size} /> : <Signal size={size} dim={connection === 'none'} />
  const second =
    connection === 'wifi' ? <Wifi size={size} /> : connection === 'cellular' && !items.airplaneMode ? <span className="ws-status-generation" style={{ fontSize: size * 0.95 }}>5G</span> : null
  return platform === 'ios' ? (
    <>
      {bars}
      {second}
    </>
  ) : (
    <>
      {second}
      {bars}
    </>
  )
}

function Airplane({ size }: { size: number }) {
  return (
    <svg width={size * 1.2} height={size * 1.2} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z" />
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

/**
 * The battery: its level as the fill, red when low, yellow in Low Power Mode, green with a bolt while charging (iOS);
 * Android fills its upright cell and adds a bolt.
 */
function Battery({ size, vertical = false, battery }: { size: number; vertical?: boolean; battery?: StatusBarItems['battery'] }) {
  const level = Math.min(1, Math.max(0, battery?.level ?? 1))
  const charging = battery?.charging ?? false
  if (vertical) {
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
  const color = charging ? '#34c759' : battery?.lowPower ? '#ffcc00' : level <= 0.2 ? '#ff3b30' : 'currentColor'
  return (
    <svg width={size * 2.2} height={size} viewBox="0 0 27 13" aria-hidden>
      <rect x="0.5" y="0.5" width="23" height="12" rx="3.8" fill="none" stroke="currentColor" opacity="0.4" />
      <rect x="2" y="2" width={Math.max(1.5, 20 * level)} height="9" rx="2.5" fill={color} />
      <path d="M25 4.5v4a2 2 0 0 0 0-4Z" fill="currentColor" opacity="0.4" />
      {charging && <path d="M13.2 2.2 9 7.4h3l-.8 3.4 4.3-5.3h-3z" fill="currentColor" stroke="var(--ws-status-cut, transparent)" strokeWidth="0.6" />}
    </svg>
  )
}
