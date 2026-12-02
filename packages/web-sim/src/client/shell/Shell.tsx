import { ArrowUUpLeftIcon, DeviceMobileIcon, MoonIcon, PictureInPictureIcon, ShieldSlashIcon, SidebarSimpleIcon, SunIcon } from '@phosphor-icons/react'
import { OrientationLockIcon, RotateDeviceIcon } from './icons.tsx'
import { createPortal } from 'react-dom'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { projectName } from 'virtual:web-sim/sim-config'
import type { Device, Platform } from '../../devices/types.ts'
import { pressBack } from '../../runtime/index.ts'
import { frameLayout, screenSize } from './geometry.ts'
import type { HostStore } from './host.ts'
import { POPOUT_PADDING, usePopout } from './popout.ts'
import { PluginOverlays } from './PluginOverlays.tsx'
import { PluginPanels } from './PluginPanels.tsx'
import { ResizeHandles, SizeFields } from './Resizer.tsx'
import { useStatusTime } from './statusTime.ts'
import { useBackdropTone } from './backdrop.ts'
import { SystemBars } from './SystemBars.tsx'
import { HapticIndicator, SystemOverlay } from './SystemOverlay.tsx'
import { LogButton, LogDrawer } from './LogDrawer.tsx'

const PATH_KEY = 'web-sim:app-path'
const STAGE_PADDING = 48
const PANELS_KEY = 'web-sim:panels-open'
const PANELS_WIDTH = 300
const LOG_OPEN_KEY = 'web-sim:log-open'
const LOG_HEIGHT_KEY = 'web-sim:log-height'
const TOOLBAR_HEIGHT = 52

export function Shell({ host }: { host: HostStore }) {
  const state = useSyncExternalStore(host.subscribe, host.getState)
  const statusBar = useSyncExternalStore(host.subscribe, host.getStatusBar)
  const ui = useSyncExternalStore(host.subscribe, host.getUi)
  const pluginVersion = useSyncExternalStore(host.plugins.subscribeAll, () => host.plugins.version)
  const statusItems = useMemo(() => host.plugins.statusBarItems(state), [host, state, pluginVersion])
  const statusTime = useStatusTime(host.plugins)
  const screenEffect = useMemo(() => host.plugins.screenEffect(state), [host, state, pluginVersion])
  const { device, orientation, appearance } = state
  const readyPlatform = usePlatformReady(device.platform)
  const [generation, setGeneration] = useState(0)
  const hasPanels = host.plugins.plugins.some((plugin) => plugin.Panel !== undefined)
  const [panelsOpen, setPanelsOpen] = useState(() => readFlag(PANELS_KEY, true))
  const showPanels = hasPanels && panelsOpen
  const [logOpen, setLogOpen] = useState(() => readFlag(LOG_OPEN_KEY, false))
  const [logHeight, setLogHeight] = useState(() => readNumber(LOG_HEIGHT_KEY, 260))
  const toggleLog = () => {
    setLogOpen(!logOpen)
    writeFlag(LOG_OPEN_KEY, !logOpen)
  }
  const resizeLog = (height: number) => {
    const clamped = Math.round(Math.min(window.innerHeight * 0.7, Math.max(120, height)))
    setLogHeight(clamped)
    try {
      localStorage.setItem(LOG_HEIGHT_KEY, String(clamped))
    } catch {
      // Storage blocked.
    }
  }
  const frameRef = useRef<HTMLIFrameElement>(null)
  const deviceRef = useRef<HTMLDivElement>(null)

  const rememberPath = useCallback(() => {
    try {
      const location = frameRef.current?.contentWindow?.location
      if (location !== undefined && location.pathname !== 'blank') {
        sessionStorage.setItem(PATH_KEY, location.pathname + location.search)
      }
    } catch {
      // The frame is mid-navigation.
    }
  }, [])

  useEffect(() => {
    window.addEventListener('beforeunload', rememberPath)
    return () => window.removeEventListener('beforeunload', rememberPath)
  }, [rememberPath])

  const changeDevice = (id: string) => {
    rememberPath()
    host.setDevice(id)
  }

  const reload = () => {
    rememberPath()
    setGeneration((value) => value + 1)
  }

  // A haptic buzzes the device: a few pixels of shake, stronger for heavier kinds. Animated without re-rendering it,
  // which would reload the app.
  useEffect(() => {
    const element = deviceRef.current
    if (ui.haptic === null || element === null) {
      return
    }
    const strength = { light: 1, soft: 1, selection: 0.6, medium: 1.5, rigid: 1.5, heavy: 2.5, success: 1.5, warning: 2, error: 2.5 }[ui.haptic.kind]
    const base = element.style.transform
    element.animate(
      [0, strength, -strength, strength, 0].map((x) => ({ transform: `${base} translateX(${x}px)` })),
      { duration: ui.haptic.kind === 'error' || ui.haptic.kind === 'warning' ? 260 : 140 },
    )
  }, [ui.haptic])

  const run = readyPlatform === device.platform ? `${device.id}:${generation}` : null
  useEffect(() => {
    if (run !== null) {
      host.startRun()
    }
  }, [host, run])

  const back = () => {
    const appWindow = frameRef.current?.contentWindow
    if (appWindow) {
      pressBack(appWindow)
    }
  }

  const layout = frameLayout(device, orientation)
  const screen = screenSize(device, orientation)
  const { popout, open: popOut, close: bringBack } = usePopout({ host, size: layout.frame, beforeMove: rememberPath })
  const fitScale = useFitScale(
    layout.frame,
    popout !== null
      ? { view: popout.window, sidebar: 0, toolbar: 0, padding: POPOUT_PADDING }
      : { view: window, sidebar: showPanels ? PANELS_WIDTH : 0, toolbar: TOOLBAR_HEIGHT + (logOpen ? logHeight : 0), padding: STAGE_PADDING },
  )
  // While a resize drag lasts the scale holds still, so the edge being dragged stays under the pointer.
  const [heldScale, setHeldScale] = useState<number | null>(null)
  const scale = heldScale ?? fitScale
  /** Resizes from a size in the current orientation. */
  const resize = (size: { width: number; height: number }) =>
    host.setScreenSize(orientation === 'portrait' ? size : { width: size.height, height: size.width })
  const content = statusBar.style === 'auto' ? (appearance === 'dark' ? 'light' : 'dark') : statusBar.style
  const homeIndicatorRef = useRef<HTMLDivElement>(null)
  const homeIndicatorHidden = statusItems.homeIndicator?.hidden ?? false
  const homeIndicatorContent = useBackdropTone(
    homeIndicatorRef,
    // Read while faded out too, so it comes back in the right colour.
    device.navigation === 'home-indicator' && !ui.navigationBar.hidden,
    appearance === 'dark' ? '#000000' : '#ffffff',
  )
  useEffect(() => {
    if (homeIndicatorContent !== null) {
      host.events.log({
        kind: 'ui.homeIndicator.color',
        actor: 'system',
        level: 'debug',
        summary: `Home indicator: ${homeIndicatorContent === 'dark' ? 'dark, over light content' : 'light, over dark content'}`,
        data: { content: homeIndicatorContent },
      })
    }
  }, [host, homeIndicatorContent])

  // A transform does not shrink the box it takes in the layout, so this box is the scaled size. It renders in the
  // stage, or in the phone's own window while it is popped out.
  const deviceSlot = (
    <div className="ws-device-slot" style={{ width: layout.frame.width * scale, height: layout.frame.height * scale }}>
    <HapticIndicator ui={ui} />
    {device.resizable !== undefined && (
      <ResizeHandles
        size={screen}
        scale={scale}
        slot={{ width: layout.frame.width * scale, height: layout.frame.height * scale }}
        onResize={resize}
        onDragChange={(dragging) => setHeldScale(dragging ? scale : null)}
      />
    )}
    <div
      ref={deviceRef}
      className="ws-device"
      style={{
        width: layout.frame.width,
        height: layout.frame.height,
        borderRadius: layout.frame.radius,
        background: device.frame.color,
        transform: `scale(${scale})`,
      }}
    >
      {layout.buttons.map((button, index) => (
        <span
          key={index}
          className={`ws-button ws-button-${button.side}`}
          style={{
            [button.side === 'left' || button.side === 'right' ? 'top' : 'left']: button.offset,
            [button.side === 'left' || button.side === 'right' ? 'height' : 'width']: button.length,
            background: device.frame.color,
          }}
        />
      ))}
      {layout.homeButton !== null && (
        <span
          className="ws-home-button"
          aria-label="Home"
          style={{
            left: layout.homeButton.x - layout.homeButton.size / 2,
            top: layout.homeButton.y - layout.homeButton.size / 2,
            width: layout.homeButton.size,
            height: layout.homeButton.size,
          }}
        />
      )}
      <div
        className="ws-screen"
        style={{
          left: layout.screen.x,
          top: layout.screen.y,
          width: screen.width,
          height: screen.height,
          borderRadius: layout.screen.radius,
          background: appearance === 'dark' ? '#000' : '#fff',
          // Plugins dim or blank the screen (the brightness, auto-lock).
          filter: screenEffect.filter,
        }}
        onPointerDownCapture={host.plugins.hearsPresses ? host.plugins.press : undefined}
      >
        {readyPlatform === device.platform && (
          <iframe
            key={`${device.id}:${generation}`}
            ref={frameRef}
            title="App"
            className="ws-app-frame"
            // Absolute, because a popped-out phone's window has no address of its own to resolve against.
            src={new URL(initialPath(), location.href).href}
            allow="clipboard-read; clipboard-write; autoplay; fullscreen"
            // The frame's preferred colour scheme follows its element's `color-scheme`, so `useColorScheme` and
            // `prefers-color-scheme` media queries in the app see the simulated appearance and update live.
            style={{ width: screen.width, height: screen.height, colorScheme: appearance }}
            // Presses in the app don't bubble out of its frame, so plugins hear them from inside it.
            onLoad={(event) => {
              if (host.plugins.hearsPresses) {
                event.currentTarget.contentWindow?.addEventListener('pointerdown', host.plugins.press, true)
              }
            }}
          />
        )}
        <PluginOverlays store={host.plugins} sim={state} />
        <SystemBars
          device={device}
          orientation={orientation}
          screen={screen}
          content={content}
          navigationContent={ui.navigationBar.style === 'auto' ? content : ui.navigationBar.style}
          navigationHidden={ui.navigationBar.hidden}
          homeIndicator={{ hidden: homeIndicatorHidden, content: homeIndicatorContent, ref: homeIndicatorRef }}
          statusBarHidden={statusBar.hidden}
          items={statusItems}
          time={statusTime}
          onBack={back}
        />
        <SystemOverlay
          host={host}
          ui={ui}
          device={device}
          appearance={appearance}
          topInset={device.insets[orientation].top}
        />
        {screenEffect.blockInput && <div className="ws-screen-block" />}
      </div>
    </div>
    </div>
  )

  return (
    <div className="ws-shell">
      <header className="ws-toolbar">
        <div className="ws-toolbar-title">
          <DeviceMobileIcon size={15} />
          <span>{projectName}</span>
        </div>
        <div className="ws-toolbar-controls">
          <DevicePicker devices={host.devices} value={device.id} onChange={changeDevice} />
          <span className="ws-divider" />
          <IconButton
            label={
              ui.orientationLock !== null
                ? `Locked to ${ui.orientationLock} by the app`
                : orientation === 'portrait'
                  ? 'Rotate to landscape'
                  : 'Rotate to portrait'
            }
            disabled={ui.orientationLock !== null}
            onClick={() => host.setOrientation(orientation === 'portrait' ? 'landscape' : 'portrait')}
          >
            {ui.orientationLock !== null ? (
              <OrientationLockIcon />
            ) : (
              <RotateDeviceIcon direction={orientation === 'portrait' ? 'left' : 'right'} />
            )}
          </IconButton>
          <IconButton
            label={appearance === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={() => host.setAppearance(appearance === 'dark' ? 'light' : 'dark')}
          >
            {appearance === 'dark' ? <MoonIcon size={16} /> : <SunIcon size={16} />}
          </IconButton>
          {device.platform === 'android' && (
            <IconButton label="Back" onClick={back}>
              <ArrowUUpLeftIcon size={16} />
            </IconButton>
          )}
          <IconButton label="Reset permissions" onClick={() => host.resetPermissions()}>
            <ShieldSlashIcon size={16} />
          </IconButton>
          <IconButton label="Reload app" onClick={reload}>
            <ReloadIcon />
          </IconButton>
          <IconButton
            label={popout !== null ? 'Bring the phone back' : 'Pop out the phone'}
            pressed={popout !== null}
            onClick={() => (popout !== null ? bringBack() : void popOut())}
          >
            <PictureInPictureIcon size={16} />
          </IconButton>
          <LogButton tab={host.events.tab} open={logOpen} onToggle={toggleLog} />
          {hasPanels && (
            <IconButton
              label={panelsOpen ? 'Hide panels' : 'Show panels'}
              pressed={panelsOpen}
              onClick={() => {
                setPanelsOpen(!panelsOpen)
                writeFlag(PANELS_KEY, !panelsOpen)
              }}
            >
              <SidebarSimpleIcon size={16} mirrored />
            </IconButton>
          )}
        </div>
        <div className="ws-toolbar-meta">
          {device.resizable !== undefined ? (
            <SizeFields size={screen} onResize={resize} />
          ) : (
            <>
              {device.screen.width} × {device.screen.height}
            </>
          )}{' '}
          @{device.pixelRatio}x
        </div>
      </header>
      <div className="ws-body">
      <div className="ws-stage-column">
      <main className="ws-stage">
        {popout === null ? (
          deviceSlot
        ) : (
          <div className="ws-popped-out">
            <PictureInPictureIcon size={28} />
            <p>The phone is in its own window.</p>
            <button type="button" className="ws-text-button" onClick={bringBack}>
              Bring it back
            </button>
          </div>
        )}
      </main>
      {logOpen && <LogDrawer tab={host.events.tab} height={logHeight} onResize={resizeLog} onClose={toggleLog} />}
      </div>
      {showPanels && <PluginPanels store={host.plugins} sim={state} />}
      {popout !== null && createPortal(deviceSlot, popout.container)}
      </div>
    </div>
  )
}

function readFlag(key: string, fallback: boolean): boolean {
  try {
    const value = localStorage.getItem(key)
    return value === null ? fallback : value === 'true'
  } catch {
    return fallback
  }
}

function readNumber(key: string, fallback: number): number {
  try {
    const value = Number(localStorage.getItem(key))
    return Number.isFinite(value) && value > 0 ? value : fallback
  } catch {
    return fallback
  }
}

function writeFlag(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, String(value))
  } catch {
    // Storage blocked.
  }
}

function initialPath(): string {
  try {
    return sessionStorage.getItem(PATH_KEY) ?? '/'
  } catch {
    return '/'
  }
}

/**
 * The dev server resolves app files for one platform at a time. The app loads once the server has switched to the
 * device's platform.
 */
function usePlatformReady(platform: Platform): Platform | null {
  const [ready, setReady] = useState<Platform | null>(null)
  useEffect(() => {
    const hot = import.meta.hot
    if (hot === undefined) {
      setReady(platform)
      return
    }
    const onReady = (data: { platform: Platform }) => {
      if (data.platform === platform) {
        setReady(platform)
      }
    }
    hot.on('web-sim:platform-ready', onReady)
    hot.send('web-sim:platform', { platform })
    return () => hot.off('web-sim:platform-ready', onReady)
  }, [platform])
  return ready
}

/** Scales the device down to fit the stage (the tab's, or its own window's when popped out), never up. */
function useFitScale(
  frame: { width: number; height: number },
  { view, sidebar, toolbar, padding }: { view: Window; sidebar: number; toolbar: number; padding: number },
): number {
  const [viewport, setViewport] = useState({ width: view.innerWidth, height: view.innerHeight })
  useLayoutEffect(() => {
    const onResize = () => setViewport({ width: view.innerWidth, height: view.innerHeight })
    onResize()
    view.addEventListener('resize', onResize)
    return () => view.removeEventListener('resize', onResize)
  }, [view])
  return Math.max(
    0.1,
    Math.min(1, (viewport.width - sidebar - padding * 2) / frame.width, (viewport.height - toolbar - padding * 2) / frame.height),
  )
}

function DevicePicker({ devices, value, onChange }: { devices: Device[]; value: string; onChange: (id: string) => void }) {
  const groups: [string, Device[]][] = [
    ['iOS', devices.filter((device) => device.platform === 'ios')],
    ['Android', devices.filter((device) => device.platform === 'android')],
  ]
  return (
    <select className="ws-select" value={value} onChange={(event) => onChange(event.target.value)} aria-label="Device">
      {groups
        .filter(([, members]) => members.length > 0)
        .map(([label, members]) => (
          <optgroup key={label} label={label}>
            {members.map((device) => (
              <option key={device.id} value={device.id}>
                {device.label}
              </option>
            ))}
          </optgroup>
        ))}
    </select>
  )
}

function IconButton({
  label,
  onClick,
  disabled = false,
  pressed,
  children,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  pressed?: boolean
  children: React.ReactNode
}) {
  return (
    <button type="button" className="ws-icon-button" onClick={onClick} data-tooltip={label} aria-label={label} aria-pressed={pressed} disabled={disabled}>
      {children}
    </button>
  )
}

function ReloadIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21 12a9 9 0 1 1-2.64-6.36L21 8" />
      <path d="M21 3v5h-5" />
    </svg>
  )
}
