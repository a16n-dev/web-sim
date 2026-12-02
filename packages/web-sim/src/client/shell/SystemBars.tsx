import type { CSSProperties } from 'react'
import type { Device, Orientation } from '../../devices/types.ts'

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
  onBack: () => void
}) {
  const color = content === 'light' ? '#ffffff' : '#000000'
  const showStatusBar = !statusBarHidden && orientation === 'portrait'
  return (
    <div className="ws-system" style={{ color }}>
      {showStatusBar && (device.platform === 'ios' ? <IosStatusBar device={device} screen={screen} /> : <AndroidStatusBar device={device} />)}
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

function IosStatusBar({ device, screen }: { device: Device; screen: { width: number } }) {
  const island = device.cutout.kind === 'island' ? device.cutout : null
  if (island === null) {
    // A device with no cutout has the classic 20-point bar: time in the middle.
    return (
      <div className="ws-status ws-status-classic" style={{ height: device.statusBarHeight }}>
        <span className="ws-status-side">
          <Signal size={10} />
          <Wifi size={10} />
        </span>
        <span className="ws-status-time">9:41</span>
        <span className="ws-status-side ws-status-right">
          <Battery size={10} />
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
        <span className="ws-status-time ws-ios-time">9:41</span>
      </span>
      <span className="ws-status-ear" style={{ ...ears, right: 0, paddingRight: 16, gap: 6 }}>
        <Signal size={12} />
        <Wifi size={12} />
        <Battery size={12} />
      </span>
    </div>
  )
}

function AndroidStatusBar({ device }: { device: Device }) {
  const centerY = device.cutout.kind === 'punch-hole' ? device.cutout.top + device.cutout.diameter / 2 : device.statusBarHeight / 2
  return (
    <div className="ws-status ws-status-android" style={{ height: device.statusBarHeight }}>
      <span className="ws-android-row" style={{ top: centerY - 10 }}>
        <span className="ws-status-time ws-android-time">9:41</span>
        <span className="ws-status-side" style={{ gap: 4 }}>
          <Wifi size={13} />
          <Signal size={13} />
          <Battery size={13} vertical />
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
          <button type="button" className="ws-nav-button" onClick={onBack} title="Back" aria-label="Back">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor"><path d="M14 2.5v13L3.5 9z" /></svg>
          </button>
          <button type="button" className="ws-nav-button" title="Home" aria-label="Home">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="9" cy="9" r="6.5" /></svg>
          </button>
          <button type="button" className="ws-nav-button" title="Recents" aria-label="Recents">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="12" height="12" rx="2" /></svg>
          </button>
        </div>
      )
    default:
      return null
  }
}

function Signal({ size }: { size: number }) {
  return (
    <svg width={size * 1.5} height={size} viewBox="0 0 18 12" fill="currentColor" aria-hidden>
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

function Battery({ size, vertical = false }: { size: number; vertical?: boolean }) {
  if (vertical) {
    return (
      <svg width={size * 0.6} height={size} viewBox="0 0 8 13" fill="currentColor" aria-hidden>
        <rect x="2.5" y="0" width="3" height="1.5" rx="0.5" />
        <rect x="0" y="1.5" width="8" height="11.5" rx="1.5" />
      </svg>
    )
  }
  return (
    <svg width={size * 2.2} height={size} viewBox="0 0 27 13" aria-hidden>
      <rect x="0.5" y="0.5" width="23" height="12" rx="3.8" fill="none" stroke="currentColor" opacity="0.4" />
      <rect x="2" y="2" width="20" height="9" rx="2.5" fill="currentColor" />
      <path d="M25 4.5v4a2 2 0 0 0 0-4Z" fill="currentColor" opacity="0.4" />
    </svg>
  )
}
