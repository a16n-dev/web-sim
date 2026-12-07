import { ArrowUUpLeftIcon, CameraIcon, DeviceMobileIcon, MoonIcon, PictureInPictureIcon, ShieldSlashIcon, SidebarSimpleIcon, SunIcon } from '@phosphor-icons/react'
import { OrientationLockIcon, RotateDeviceIcon } from './icons.tsx'
import { createPortal, flushSync } from 'react-dom'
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
import { downloadScreenshot, setScreenElement } from './screenshot.ts'
import { SystemOverlay } from './SystemOverlay.tsx'
import { LogButton, LogDrawer } from './LogDrawer.tsx'
import { CookiesButton } from './Cookies.tsx'
import { ResetButton } from './ResetApp.tsx'

const PATH_KEY = 'web-sim:app-path'
const STAGE_PADDING = 48
const PANELS_KEY = 'web-sim:panels-open'
const PANELS_WIDTH = 300
const LOG_OPEN_KEY = 'web-sim:log-open'
const LOG_WIDTH_KEY = 'web-sim:log-width'
const TOOLBAR_HEIGHT = 52
/** Where the status bar's content is read, as fractions of the bar: under the time, and under the icons. */
const STATUS_BAR_POINTS = [
  [0.12, 0.5],
  [0.18, 0.5],
  [0.24, 0.5],
  [0.76, 0.5],
  [0.82, 0.5],
  [0.88, 0.5],
] as const

export function Shell({ host }: { host: HostStore }) {
  const state = useSyncExternalStore(host.subscribe, host.getState)
  const statusBar = useSyncExternalStore(host.subscribe, host.getStatusBar)
  const ui = useSyncExternalStore(host.subscribe, host.getUi)
  const pluginVersion = useSyncExternalStore(host.plugins.subscribeAll, () => host.plugins.version)
  const statusItems = useMemo(() => host.plugins.statusBarItems(state), [host, state, pluginVersion])
  const statusTime = useStatusTime(host.plugins)
  const screenEffect = useMemo(() => host.plugins.screenEffect(state), [host, state, pluginVersion])
  const { device, orientation, appearance, appAppearance } = state
  const readyPlatform = usePlatformReady(device.platform)
  const [generation, setGeneration] = useState(0)
  const hasPanels = host.plugins.plugins.some((plugin) => plugin.Panel !== undefined)
  const [panelsOpen, setPanelsOpen] = useState(() => readFlag(PANELS_KEY, true))
  const showPanels = hasPanels && panelsOpen
  const [logOpen, setLogOpen] = useState(() => readFlag(LOG_OPEN_KEY, false))
  const [logWidth, setLogWidth] = useState(() => readNumber(LOG_WIDTH_KEY, 440))
  const toggleLog = () => {
    setLogOpen(!logOpen)
    writeFlag(LOG_OPEN_KEY, !logOpen)
  }
  const resizeLog = (width: number) => {
    const clamped = Math.round(Math.min(window.innerWidth * 0.6, Math.max(300, width)))
    setLogWidth(clamped)
    try {
      localStorage.setItem(LOG_WIDTH_KEY, String(clamped))
    } catch {
      // Storage blocked.
    }
  }
  const frameRef = useRef<HTMLIFrameElement>(null)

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

  // A relaunch takes the app's frame away while its work runs (a reset clearing the app's data), so nothing the app
  // does on its way out lands after the clear, and its databases are closed for deleting.
  const [stopped, setStopped] = useState(false)
  useEffect(
    () =>
      host.onRelaunch(async (work) => {
        rememberPath()
        flushSync(() => setStopped(true))
        try {
          await work()
        } finally {
          setGeneration((value) => value + 1)
          setStopped(false)
        }
      }),
    [host, rememberPath],
  )

  const run = readyPlatform === device.platform && !stopped ? `${device.id}:${generation}` : null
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
      : { view: window, sidebar: (showPanels ? PANELS_WIDTH : 0) + (logOpen ? logWidth : 0), toolbar: TOOLBAR_HEIGHT, padding: STAGE_PADDING },
  )
  // While a resize drag lasts the scale holds still, so the edge being dragged stays under the pointer.
  const [heldScale, setHeldScale] = useState<number | null>(null)
  const scale = heldScale ?? fitScale
  // The app has drawn its first frame for this run once its frame has loaded and painted.
  const [paintedRun, setPaintedRun] = useState<string | null>(null)
  const veiled = useScreenVeil(
    `${device.id}|${orientation}|${screen.width}x${screen.height}|${scale.toFixed(3)}`,
    run !== paintedRun,
    heldScale !== null,
  )
  /** Resizes from a size in the current orientation. */
  const resize = (size: { width: number; height: number }) =>
    host.setScreenSize(orientation === 'portrait' ? size : { width: size.height, height: size.width })
  /** The content colour that follows the app's appearance: light content in dark mode. */
  const schemeContent = appAppearance === 'dark' ? 'light' : 'dark'
  const statusStyle = statusBar.screenStyle ?? statusBar.style
  // iOS's default style (since iOS 17) picks light or dark from the content under the bar, which is read here.
  const statusAdaptive = statusStyle === 'default' && device.platform === 'ios'
  const statusBarRef = useRef<HTMLDivElement>(null)
  const statusTone = useBackdropTone(
    statusBarRef,
    statusAdaptive && !statusBar.hidden && orientation === 'portrait',
    appAppearance === 'dark' ? '#000000' : '#ffffff',
    STATUS_BAR_POINTS,
  )
  const content = statusStyle === 'light' || statusStyle === 'dark' ? statusStyle : statusAdaptive ? (statusTone ?? schemeContent) : schemeContent
  useEffect(() => {
    if (statusAdaptive && statusTone !== null) {
      host.events.log({
        kind: 'ui.statusBar.color',
        actor: 'system',
        level: 'debug',
        summary: `Status bar: ${statusTone === 'dark' ? 'dark, over light content' : 'light, over dark content'}`,
        data: { content: statusTone },
      })
    }
  }, [host, statusAdaptive, statusTone])
  const homeIndicatorRef = useRef<HTMLDivElement>(null)
  const homeIndicatorHidden = statusItems.homeIndicator?.hidden ?? false
  const homeIndicatorContent = useBackdropTone(
    homeIndicatorRef,
    // Read while faded out too, so it comes back in the right colour.
    device.navigation === 'home-indicator' && !ui.navigationBar.hidden,
    appAppearance === 'dark' ? '#000000' : '#ffffff',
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

  // The device is drawn at `scale` with CSS zoom, not a transform. Zoom reaches into the app's frame as its
  // devicePixelRatio, so the app lays out and snaps its edges to real screen pixels, as Yoga rounds to the phone's
  // pixel grid. A scale transform lays the app out at the browser's own ratio and scales the drawing: an edge lands
  // between two screen pixels and is blended, and what scrolls behind a bar shows through as a hairline at its edge.
  // The slot is the scaled size. It renders in the stage, or in the phone's own window while it is popped out.
  const deviceSlot = (
    <div className="ws-device-slot" style={{ width: layout.frame.width * scale, height: layout.frame.height * scale }}>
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
      className="ws-device"
      style={{
        width: layout.frame.width,
        height: layout.frame.height,
        borderRadius: layout.frame.radius,
        background: device.frame.color,
        zoom: scale,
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
        ref={setScreenElement}
        className="ws-screen"
        style={{
          left: layout.screen.x,
          top: layout.screen.y,
          width: screen.width,
          height: screen.height,
          borderRadius: layout.screen.radius,
          background: appAppearance === 'dark' ? '#000' : '#fff',
          // Plugins dim or blank the screen (the brightness, auto-lock).
          filter: screenEffect.filter,
        }}
        onPointerDownCapture={host.plugins.hearsPresses ? host.plugins.press : undefined}
      >
        {readyPlatform === device.platform && !stopped && (
          <iframe
            key={`${device.id}:${generation}`}
            ref={frameRef}
            title="App"
            className="ws-app-frame"
            // Absolute, because a popped-out phone's window has no address of its own to resolve against.
            src={new URL(initialPath(), location.href).href}
            allow="clipboard-read; clipboard-write; autoplay; fullscreen"
            // The frame's preferred colour scheme follows its element's `color-scheme`, so `useColorScheme` and
            // `prefers-color-scheme` media queries in the app see the app's appearance and update live.
            style={{ width: screen.width, height: screen.height, colorScheme: appAppearance }}
            // Presses in the app don't bubble out of its frame, so plugins hear them from inside it.
            onLoad={(event) => {
              if (host.plugins.hearsPresses) {
                event.currentTarget.contentWindow?.addEventListener('pointerdown', host.plugins.press, true)
              }
              const loaded = run
              afterPaint(event.currentTarget.contentWindow, () => setPaintedRun(loaded))
            }}
          />
        )}
        <PluginOverlays store={host.plugins} sim={state} />
        <SystemBars
          device={device}
          orientation={orientation}
          screen={screen}
          content={content}
          statusBarRef={statusBarRef}
          statusAdaptive={statusAdaptive}
          navigationContent={ui.navigationBar.style === 'light' || ui.navigationBar.style === 'dark' ? ui.navigationBar.style : statusAdaptive ? schemeContent : content}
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
          appearance={appAppearance}
          topInset={device.insets[orientation].top}
        />
        {screenEffect.blockInput && <div className="ws-screen-block" />}
        <div className={`ws-screen-veil${appAppearance === 'dark' ? ' ws-screen-veil-dark' : ''}`} data-shown={veiled ? '' : undefined} aria-hidden />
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
          <ScreenshotButton deviceId={device.id} pixelRatio={device.pixelRatio} />
          <IconButton
            label={popout !== null ? 'Bring the phone back' : 'Pop out the phone'}
            pressed={popout !== null}
            onClick={() => (popout !== null ? bringBack() : void popOut())}
          >
            <PictureInPictureIcon size={16} />
          </IconButton>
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
        <div className="ws-toolbar-end">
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
          {/* The developer's tools, apart from the phone's own controls: what the app's requests left, and the log. */}
          <div className="ws-toolbar-group" role="group" aria-label="Developer tools">
            <ResetButton host={host} />
            <CookiesButton host={host} />
            <LogButton tab={host.events.tab} open={logOpen} onToggle={toggleLog} />
          </div>
        </div>
      </header>
      <div className="ws-body">
      {logOpen && <LogDrawer tab={host.events.tab} width={logWidth} onResize={resizeLog} onClose={toggleLog} />}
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

/** How long the screen holds still before its veil lifts. */
const SETTLE_MS = 260
/** The longest the veil waits for a loading app, so an app that never finishes loading still shows. */
const LOAD_VEIL_MS = 6000

/**
 * Whether the screen's veil shows: while its layout (`layoutKey`: size, scale, device, orientation) keeps changing and
 * for a moment after, while the app loads (not on the first launch, which shows the app drawing in), and while a drag
 * holds it.
 */
function useScreenVeil(layoutKey: string, loading: boolean, holding: boolean): boolean {
  const [changing, setChanging] = useState(false)
  const lastKey = useRef(layoutKey)
  useLayoutEffect(() => {
    if (layoutKey === lastKey.current) {
      return
    }
    lastKey.current = layoutKey
    setChanging(true)
    const timer = setTimeout(() => setChanging(false), SETTLE_MS)
    return () => clearTimeout(timer)
  }, [layoutKey])
  // A load counts once the shell has shown a running app: the first launch isn't covered.
  const [launched, setLaunched] = useState(false)
  const [loadTimedOut, setLoadTimedOut] = useState(false)
  useEffect(() => {
    if (!loading) {
      setLaunched(true)
      setLoadTimedOut(false)
      return
    }
    const timer = setTimeout(() => setLoadTimedOut(true), LOAD_VEIL_MS)
    return () => clearTimeout(timer)
  }, [loading])
  return changing || holding || (launched && loading && !loadTimedOut)
}

/** Calls back once a window has painted a frame, two animation frames on (a frame's paint lands after its rAF). */
function afterPaint(view: Window | null, callback: () => void): void {
  const raf = view?.requestAnimationFrame.bind(view) ?? requestAnimationFrame
  raf(() => raf(() => setTimeout(callback, 60)))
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

/**
 * Saves the phone as a PNG at the device's pixel ratio: in its frame, or with Option (Alt) held the screen alone, as
 * the phone's own screenshot would be.
 */
function ScreenshotButton({ deviceId, pixelRatio }: { deviceId: string; pixelRatio: number }) {
  const [busy, setBusy] = useState(false)
  const take = async (frame: boolean) => {
    setBusy(true)
    try {
      await downloadScreenshot(deviceId, { pixelRatio, frame })
    } catch (error) {
      console.error('web-sim: the screenshot failed', error)
    } finally {
      setBusy(false)
    }
  }
  const label = `Screenshot @${pixelRatio}x (${navigator.platform.startsWith('Mac') ? '⌥' : 'Alt'}-click: screen only)`
  return (
    <button
      type="button"
      className="ws-icon-button"
      onClick={(event) => void take(!event.altKey)}
      data-tooltip={label}
      aria-label={label}
      disabled={busy}
    >
      <CameraIcon size={16} />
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
