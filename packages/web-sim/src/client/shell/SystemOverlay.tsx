import { useEffect, useState } from 'react'
import type { Appearance, Device, DialogButton, DialogResult, Orientation, Platform } from '../../runtime/index.ts'
import type { HostStore, QueuedDialog, QueuedNotification, SystemUi } from './host.ts'
import { permissionPrompt, type PromptButton } from './permissionCopy.ts'
import { SystemSheet } from './SystemSheets.tsx'
import { PhotoPicker } from './PhotoPicker.tsx'
import { SystemCamera, TouchId } from './SystemCamera.tsx'

/**
 * The system UI an OS draws over apps: the splash screen, alerts, action sheets, permission prompts, biometric
 * prompts and notification banners. Each is drawn in the device platform's style.
 */
export function SystemOverlay({
  host,
  ui,
  device,
  appearance,
  topInset,
}: {
  host: HostStore
  ui: SystemUi
  device: Device
  appearance: Appearance
  topInset: number
}) {
  const dialog = ui.dialogs[0]
  const platform = device.platform
  return (
    <div className={`ws-overlay ws-${platform} ws-${appearance}`}>
      <Splash host={host} ui={ui} appearance={appearance} />
      {dialog !== undefined && (
        <DialogView
          key={dialog.id}
          queued={dialog}
          platform={platform}
          app={host.app.name}
          usageDescriptions={host.app.usageDescriptions}
          device={device}
          topInset={topInset}
          orientation={host.getState().orientation}
          respond={(result) => host.respondToDialog(dialog.id, result)}
        />
      )}
      <div className="ws-banners" style={{ top: platform === 'ios' ? Math.max(topInset - 4, 8) : topInset }}>
        {ui.notifications.slice(-3).map((notification) => (
          <Banner
            key={notification.key}
            notification={notification}
            platform={platform}
            app={host.app.name}
            icon={host.app.icon}
            dismiss={(tapped) => host.dismissNotification(notification.key, tapped)}
          />
        ))}
      </div>
    </div>
  )
}

function Splash({ host, ui, appearance }: { host: HostStore; ui: SystemUi; appearance: Appearance }) {
  const splash = host.app.splash
  const [rendered, setRendered] = useState(ui.splash.visible)
  useEffect(() => {
    if (ui.splash.visible) {
      setRendered(true)
      return
    }
    const timer = setTimeout(() => setRendered(false), ui.splash.fadeMs)
    return () => clearTimeout(timer)
  }, [ui.splash])
  if (splash === null || !rendered) {
    return null
  }
  return (
    <div
      className="ws-splash"
      style={{
        background: appearance === 'dark' ? (splash.darkBackgroundColor ?? splash.backgroundColor) : splash.backgroundColor,
        opacity: ui.splash.visible ? 1 : 0,
        transition: `opacity ${ui.splash.fadeMs}ms ease`,
      }}
    >
      {splash.image !== undefined && <img src={splash.image} alt="" style={{ width: splash.imageWidth }} />}
    </div>
  )
}

function DialogView({
  queued,
  platform,
  app,
  usageDescriptions,
  device,
  topInset,
  orientation,
  respond,
}: {
  queued: QueuedDialog
  platform: Platform
  app: string
  usageDescriptions: Record<string, string>
  device: Device
  topInset: number
  orientation: Orientation
  respond: (result: DialogResult) => void
}) {
  const { dialog } = queued
  switch (dialog.kind) {
    case 'alert':
      return (
        <Alert
          platform={platform}
          title={dialog.title}
          message={dialog.message}
          buttons={alertButtons(dialog.buttons)}
          stacked={dialog.buttons.length > 2}
          input={dialog.input}
          respond={respond}
        />
      )
    case 'permission': {
      const prompt = permissionPrompt(platform, dialog.permission, app, usageDescriptions, dialog.message)
      return (
        <Alert
          platform={platform}
          title={prompt.title}
          message={prompt.message}
          buttons={prompt.buttons}
          stacked={prompt.stacked}
          permission
          respond={respond}
        />
      )
    }
    case 'action-sheet':
      return <ActionSheet platform={platform} title={dialog.title} message={dialog.message} buttons={dialog.buttons} respond={respond} />
    case 'biometric': {
      const sensor = dialog.sensor ?? (platform === 'android' ? 'fingerprint' : device.navigation === 'home-button' ? 'touch' : 'face')
      if (platform === 'ios' && sensor !== 'face') {
        return <TouchId app={app} reason={dialog.reason} cancelLabel={dialog.cancelLabel} respond={respond} />
      }
      return <Biometric platform={platform} face={sensor === 'face'} app={app} reason={dialog.reason} cancelLabel={dialog.cancelLabel} respond={respond} />
    }
    case 'store-review':
    case 'share':
    case 'compose':
      return <SystemSheet dialog={dialog} platform={platform} respond={respond} />
    case 'photo-picker':
      return <PhotoPicker dialog={dialog} platform={platform} topInset={topInset} respond={respond} />
    case 'camera':
      return <SystemCamera platform={platform} initialFacing={dialog.facing} feeds={dialog.feeds} orientation={orientation} respond={respond} />
  }
}

/** iOS shows the cancel button bold; with two buttons it sits on the left. */
function alertButtons(buttons: DialogButton[]): PromptButton[] {
  const list = (buttons.length > 0 ? buttons : [{ text: 'OK' }]).map((button, index) => ({
    text: button.text,
    result: index,
    bold: button.style === 'cancel',
    destructive: button.style === 'destructive',
  }))
  return list
}

function Alert({
  platform,
  title,
  message,
  buttons,
  stacked,
  input,
  permission = false,
  respond,
}: {
  platform: Platform
  title: string
  message?: string
  buttons: (PromptButton & { destructive?: boolean })[]
  stacked: boolean
  input?: { secure?: boolean; defaultValue?: string; placeholder?: string }
  permission?: boolean
  respond: (result: DialogResult) => void
}) {
  const [text, setText] = useState(input?.defaultValue ?? '')
  const press = (result: number) => respond({ button: result, text: input ? text : undefined })
  if (platform === 'android') {
    return (
      <div className="ws-scrim ws-scrim-center">
        <div className={`ws-m3-dialog ${permission ? 'ws-m3-permission' : ''}`} role="alertdialog">
          {permission && <div className="ws-m3-permission-icon">●</div>}
          <div className="ws-m3-title">{title}</div>
          {message && <div className="ws-m3-message">{message}</div>}
          {input && (
            <input
              className="ws-m3-input"
              autoFocus
              type={input.secure ? 'password' : 'text'}
              placeholder={input.placeholder}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          )}
          <div className={stacked || permission ? 'ws-m3-actions-stacked' : 'ws-m3-actions'}>
            {(stacked || permission ? buttons : [...buttons].reverse()).map((button) => (
              <button key={button.text} type="button" className="ws-m3-button" onClick={() => press(button.result)}>
                {button.text}
              </button>
            ))}
          </div>
        </div>
      </div>
    )
  }
  return (
    <div className="ws-scrim ws-scrim-center">
      <div className="ws-ios-alert" role="alertdialog">
        <div className="ws-ios-alert-text">
          <div className="ws-ios-alert-title">{title}</div>
          {message && <div className="ws-ios-alert-message">{message}</div>}
          {input && (
            <input
              className="ws-ios-alert-input"
              autoFocus
              type={input.secure ? 'password' : 'text'}
              placeholder={input.placeholder}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          )}
        </div>
        <div className={stacked ? 'ws-ios-alert-buttons-stacked' : 'ws-ios-alert-buttons'}>
          {buttons.map((button) => (
            <button
              key={button.text}
              type="button"
              className={`ws-ios-alert-button ${button.bold ? 'ws-bold' : ''} ${button.destructive ? 'ws-destructive' : ''}`}
              onClick={() => press(button.result)}
            >
              {button.text}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function ActionSheet({
  platform,
  title,
  message,
  buttons,
  respond,
}: {
  platform: Platform
  title?: string
  message?: string
  buttons: DialogButton[]
  respond: (result: DialogResult) => void
}) {
  const cancelIndex = buttons.findIndex((button) => button.style === 'cancel')
  if (platform === 'android') {
    return (
      <div className="ws-scrim ws-scrim-bottom" onClick={() => respond({ button: cancelIndex })}>
        <div className="ws-m3-sheet" onClick={(event) => event.stopPropagation()}>
          <div className="ws-m3-sheet-handle" />
          {title && <div className="ws-m3-sheet-title">{title}</div>}
          {message && <div className="ws-m3-message">{message}</div>}
          {buttons.map((button, index) =>
            index === cancelIndex ? null : (
              <button key={index} type="button" className={`ws-m3-sheet-item ${button.style === 'destructive' ? 'ws-destructive' : ''}`} onClick={() => respond({ button: index })}>
                {button.text}
              </button>
            ),
          )}
        </div>
      </div>
    )
  }
  return (
    <div className="ws-scrim ws-scrim-bottom" onClick={() => respond({ button: cancelIndex })}>
      <div className="ws-ios-sheet" onClick={(event) => event.stopPropagation()}>
        <div className="ws-ios-sheet-group">
          {(title || message) && (
            <div className="ws-ios-sheet-header">
              {title && <div className="ws-ios-sheet-title">{title}</div>}
              {message && <div className="ws-ios-sheet-message">{message}</div>}
            </div>
          )}
          {buttons.map((button, index) =>
            index === cancelIndex ? null : (
              <button key={index} type="button" className={`ws-ios-sheet-button ${button.style === 'destructive' ? 'ws-destructive' : ''}`} onClick={() => respond({ button: index })}>
                {button.text}
              </button>
            ),
          )}
        </div>
        {cancelIndex >= 0 && (
          <button type="button" className="ws-ios-sheet-group ws-ios-sheet-button ws-bold" onClick={() => respond({ button: cancelIndex })}>
            {buttons[cancelIndex].text}
          </button>
        )}
      </div>
    </div>
  )
}

/**
 * The OS's biometric prompt, with the simulator's controls for what the sensor sees under it.
 */
function Biometric({
  platform,
  face,
  app,
  reason,
  cancelLabel,
  respond,
}: {
  platform: Platform
  face: boolean
  app: string
  reason?: string
  cancelLabel?: string
  respond: (result: DialogResult) => void
}) {
  const controls = (
    <div className="ws-sim-controls">
      <button type="button" onClick={() => respond({ button: 0 })}>
        {face ? 'Matching face' : 'Matching finger'}
      </button>
      <button type="button" onClick={() => respond({ button: 1 })}>
        {face ? 'Non-matching face' : 'Non-matching finger'}
      </button>
    </div>
  )
  if (platform === 'android') {
    return (
      <div className="ws-scrim ws-scrim-bottom">
        <div className="ws-m3-sheet ws-biometric-sheet">
          <div className="ws-m3-sheet-title">{app}</div>
          {reason && <div className="ws-m3-message">{reason}</div>}
          <div className="ws-fingerprint">{face ? <FaceIdIcon size={40} /> : <FingerprintIcon />}</div>
          <div className="ws-m3-message">{face ? 'Look at your phone' : 'Touch the fingerprint sensor'}</div>
          <div className="ws-m3-actions">
            <button type="button" className="ws-m3-button" onClick={() => respond({ button: 2 })}>
              {cancelLabel ?? 'Cancel'}
            </button>
          </div>
          {controls}
        </div>
      </div>
    )
  }
  return (
    <div className="ws-scrim ws-scrim-center ws-scrim-clear">
      <div className="ws-faceid">
        <FaceIdIcon />
        <span>Face ID</span>
      </div>
      {controls}
    </div>
  )
}

function Banner({
  notification,
  platform,
  app,
  icon,
  dismiss,
}: {
  notification: QueuedNotification
  platform: Platform
  app: string
  icon?: string
  dismiss: (tapped: boolean) => void
}) {
  useEffect(() => {
    const timer = setTimeout(() => dismiss(false), 5000)
    return () => clearTimeout(timer)
  }, [dismiss])
  return (
    <button type="button" className={`ws-banner ws-banner-${platform}`} onClick={() => dismiss(true)}>
      {icon ? <img className="ws-banner-icon" src={icon} alt="" /> : <span className="ws-banner-icon" />}
      <span className="ws-banner-text">
        <span className="ws-banner-meta">
          <span>{platform === 'ios' ? (notification.title ?? app) : `${app} • now`}</span>
          {platform === 'ios' && <span className="ws-banner-time">now</span>}
        </span>
        {platform === 'android' && notification.title && <span className="ws-banner-title">{notification.title}</span>}
        {notification.subtitle && <span className="ws-banner-title">{notification.subtitle}</span>}
        {notification.body && <span className="ws-banner-body">{notification.body}</span>}
      </span>
    </button>
  )
}

function FaceIdIcon({ size = 64 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" aria-hidden>
      <path d="M4 18V12a8 8 0 0 1 8-8h6M46 4h6a8 8 0 0 1 8 8v6M60 46v6a8 8 0 0 1-8 8h-6M18 60h-6a8 8 0 0 1-8-8v-6" />
      <path d="M22 24v4M42 24v4M32 24v12h-3M24 44c4.5 4 11.5 4 16 0" />
    </svg>
  )
}

function FingerprintIcon() {
  return (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
      <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
      <path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
      <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" />
      <path d="M2 12a10 10 0 0 1 18-6" />
      <path d="M2 16h.01" />
      <path d="M21.8 16c.2-2 .131-5.354 0-6" />
      <path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
      <path d="M8.65 22c.21-.66.45-1.32.57-2" />
      <path d="M9 6.8a6 6 0 0 1 9 5.2v2" />
    </svg>
  )
}

/** The device shakes a little for a haptic, and the kind shows beside it. */
export function HapticIndicator({ ui }: { ui: SystemUi }) {
  const [shown, setShown] = useState<SystemUi['haptic']>(null)
  useEffect(() => {
    if (ui.haptic === null) {
      return
    }
    setShown(ui.haptic)
    const timer = setTimeout(() => setShown(null), 900)
    return () => clearTimeout(timer)
  }, [ui.haptic])
  return shown === null ? null : (
    <div key={shown.id} className="ws-haptic">
      <span className="ws-haptic-dot" />
      Haptic · {shown.kind}
    </div>
  )
}
