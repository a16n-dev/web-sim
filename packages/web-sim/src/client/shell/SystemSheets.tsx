import {
  ArrowLeft,
  ArrowUp,
  Bluetooth,
  Copy,
  File,
  Folder,
  Link,
  Mail,
  MessageCircle,
  Paperclip,
  Plus,
  Printer,
  RadioTower,
  SendHorizontal,
  Star,
  StickyNote,
  X,
} from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { app as appInfo, insets, useSimState, type Dialog, type DialogResult, type Platform } from '../../runtime/index.ts'

type SheetDialog = Extract<Dialog, { kind: 'store-review' | 'share' | 'compose' }>

/**
 * System sheets other apps put over the app: the store's rating prompt, the share sheet, and the message and mail
 * compose sheets. Each in the platform's style, with generic targets in place of other apps' brands.
 */
export function SystemSheet({ dialog, platform, respond }: { dialog: SheetDialog; platform: Platform; respond: (result: DialogResult) => void }) {
  switch (dialog.kind) {
    case 'store-review':
      return platform === 'ios' ? <IosReview respond={respond} /> : <PlayReview respond={respond} />
    case 'share':
      return platform === 'ios' ? <IosShare dialog={dialog} respond={respond} /> : <AndroidShare dialog={dialog} respond={respond} />
    case 'compose':
      if (dialog.channel === 'sms') {
        return platform === 'ios' ? <IosMessage dialog={dialog} respond={respond} /> : <AndroidMessage dialog={dialog} respond={respond} />
      }
      return platform === 'ios' ? <IosMail dialog={dialog} respond={respond} /> : <AndroidMail dialog={dialog} respond={respond} />
  }
}

function AppIcon({ size, radius }: { size: number; radius: number }) {
  const icon = appInfo().icon
  return icon ? (
    <img className="ws-sheet-app-icon" src={icon} alt="" style={{ width: size, height: size, borderRadius: radius }} />
  ) : (
    <span className="ws-sheet-app-icon" style={{ width: size, height: size, borderRadius: radius }} />
  )
}

function Stars({ value, onChange, size }: { value: number; onChange: (stars: number) => void; size: number }) {
  return (
    <div className="ws-review-stars">
      {[1, 2, 3, 4, 5].map((stars) => {
        const label = stars === 1 ? '1 star' : `${stars} stars`
        return (
          <button key={stars} type="button" title={label} aria-label={label} onClick={() => onChange(stars)}>
            <Star size={size} strokeWidth={1.6} fill={stars <= value ? 'currentColor' : 'none'} />
          </button>
        )
      })}
    </div>
  )
}

/** SKStoreReviewController's prompt: Not Now until a star is tapped, then Cancel and Submit. */
function IosReview({ respond }: { respond: (result: DialogResult) => void }) {
  const [stars, setStars] = useState(0)
  return (
    <div className="ws-scrim ws-scrim-center">
      <div className="ws-ios-alert ws-review-ios" role="alertdialog">
        <div className="ws-ios-alert-text">
          <AppIcon size={60} radius={13} />
          <div className="ws-ios-alert-title">Enjoying {appInfo().name}?</div>
          <div className="ws-ios-alert-message">Tap a star to rate it on the App Store.</div>
        </div>
        <Stars value={stars} onChange={setStars} size={30} />
        <div className="ws-ios-alert-buttons">
          {stars === 0 ? (
            <button type="button" className="ws-ios-alert-button" onClick={() => respond({ button: 0 })}>
              Not Now
            </button>
          ) : (
            <>
              <button type="button" className="ws-ios-alert-button" onClick={() => respond({ button: 0 })}>
                Cancel
              </button>
              <button type="button" className="ws-ios-alert-button ws-bold" onClick={() => respond({ button: 1, text: String(stars) })}>
                Submit
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/** Google Play's in-app review sheet. */
function PlayReview({ respond }: { respond: (result: DialogResult) => void }) {
  const [stars, setStars] = useState(0)
  const [review, setReview] = useState('')
  return (
    <div className="ws-scrim ws-scrim-bottom" onClick={() => respond({ button: 0 })}>
      <div className="ws-m3-sheet ws-review-play" onClick={(event) => event.stopPropagation()}>
        <div className="ws-review-play-app">
          <AppIcon size={40} radius={10} />
          <span>{appInfo().name}</span>
        </div>
        <div className="ws-m3-sheet-title">Rate this app</div>
        <div className="ws-m3-message">Tell others what you think</div>
        <Stars value={stars} onChange={setStars} size={36} />
        {stars > 0 && (
          <textarea
            className="ws-m3-input ws-review-play-text"
            placeholder="Describe your experience (optional)"
            value={review}
            onChange={(event) => setReview(event.target.value)}
          />
        )}
        <div className="ws-m3-actions">
          <button type="button" className="ws-m3-button" onClick={() => respond({ button: 0 })}>
            Not now
          </button>
          <button type="button" className="ws-m3-button ws-m3-filled" disabled={stars === 0} onClick={() => respond({ button: 1, text: String(stars) })}>
            Submit
          </button>
        </div>
      </div>
    </div>
  )
}

type Target = { label: string; icon: ReactNode; color: string }

const IOS_TARGETS: Target[] = [
  { label: 'Nearby', icon: <RadioTower size={28} />, color: '#2f9bff' },
  { label: 'Messages', icon: <MessageCircle size={28} />, color: '#34c759' },
  { label: 'Mail', icon: <Mail size={28} />, color: '#1a8cff' },
  { label: 'Notes', icon: <StickyNote size={28} />, color: '#f5c400' },
  { label: 'Files', icon: <Folder size={28} />, color: '#1e7cf2' },
]

const IOS_ACTIONS: Target[] = [
  { label: 'Copy', icon: <Copy size={20} />, color: '' },
  { label: 'Save to Files', icon: <Folder size={20} />, color: '' },
  { label: 'Print', icon: <Printer size={20} />, color: '' },
]

const ANDROID_TARGETS: Target[] = [
  { label: 'Messages', icon: <MessageCircle size={24} />, color: '#1a73e8' },
  { label: 'Email', icon: <Mail size={24} />, color: '#d93025' },
  { label: 'Files', icon: <Folder size={24} />, color: '#188038' },
  { label: 'Nearby', icon: <RadioTower size={24} />, color: '#5f6368' },
  { label: 'Bluetooth', icon: <Bluetooth size={24} />, color: '#1967d2' },
  { label: 'Notes', icon: <StickyNote size={24} />, color: '#f9ab00' },
]

/** What is shared, as the sheet's header names it: a file's name, or a link's host. */
function describe(dialog: Extract<Dialog, { kind: 'share' }>): { name: string; detail: string; link: boolean } {
  try {
    const url = new URL(dialog.url)
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      return { name: url.host, detail: dialog.url, link: true }
    }
  } catch {
    // A bare path.
  }
  const name = decodeURIComponent(dialog.url.split(/[/\\]/).pop() || dialog.url)
  const extension = name.includes('.') ? name.split('.').pop()!.toUpperCase() : ''
  return { name, detail: dialog.mimeType ?? (extension ? `${extension} file` : 'File'), link: false }
}

function copy(text: string): void {
  void navigator.clipboard?.writeText(text).catch(() => undefined)
}

function IosShare({ dialog, respond }: { dialog: Extract<Dialog, { kind: 'share' }>; respond: (result: DialogResult) => void }) {
  const what = describe(dialog)
  const pick = (index: number) => respond({ button: index })
  return (
    <div className="ws-scrim ws-scrim-bottom" onClick={() => respond({ button: -1 })}>
      <div className="ws-share-ios" onClick={(event) => event.stopPropagation()}>
        <div className="ws-share-ios-header">
          <span className="ws-share-thumb">{what.link ? <Link size={20} /> : <File size={20} />}</span>
          <span className="ws-share-what">
            <span className="ws-share-name">{what.name}</span>
            <span className="ws-share-detail">{what.detail}</span>
          </span>
          <button type="button" className="ws-share-close" title="Close" aria-label="Close" onClick={() => respond({ button: -1 })}>
            <X size={15} strokeWidth={2.6} />
          </button>
        </div>
        <div className="ws-share-ios-targets">
          {IOS_TARGETS.map((target, index) => (
            <button key={target.label} type="button" className="ws-share-target" onClick={() => pick(index)}>
              <span className="ws-share-target-icon" style={{ background: target.color }}>
                {target.icon}
              </span>
              <span>{target.label}</span>
            </button>
          ))}
        </div>
        <div className="ws-share-ios-actions">
          {IOS_ACTIONS.map((action, index) => (
            <button
              key={action.label}
              type="button"
              onClick={() => {
                if (action.label === 'Copy') {
                  copy(dialog.url)
                }
                pick(IOS_TARGETS.length + index)
              }}
            >
              <span>{action.label}</span>
              {action.icon}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function AndroidShare({ dialog, respond }: { dialog: Extract<Dialog, { kind: 'share' }>; respond: (result: DialogResult) => void }) {
  const what = describe(dialog)
  return (
    <div className="ws-scrim ws-scrim-bottom" onClick={() => respond({ button: -1 })}>
      <div className="ws-m3-sheet ws-share-android" onClick={(event) => event.stopPropagation()}>
        <div className="ws-m3-sheet-handle" />
        {dialog.title && <div className="ws-share-android-title">{dialog.title}</div>}
        <div className="ws-share-android-preview">
          <span className="ws-share-thumb">{what.link ? <Link size={20} /> : <File size={20} />}</span>
          <span className="ws-share-what">
            <span className="ws-share-name">{what.name}</span>
            <span className="ws-share-detail">{what.detail}</span>
          </span>
          <button
            type="button"
            className="ws-share-copy"
            title="Copy"
            aria-label="Copy"
            onClick={() => {
              copy(dialog.url)
              respond({ button: ANDROID_TARGETS.length })
            }}
          >
            <Copy size={18} />
          </button>
        </div>
        <div className="ws-share-android-apps">
          {ANDROID_TARGETS.map((target, index) => (
            <button key={target.label} type="button" className="ws-share-target" onClick={() => respond({ button: index })}>
              <span className="ws-share-target-icon" style={{ background: target.color }}>
                {target.icon}
              </span>
              <span>{target.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

type Compose = Extract<Dialog, { kind: 'compose' }>

function Recipients({ list }: { list: string[] }) {
  return (
    <span className="ws-compose-recipients">
      {list.map((recipient, index) => (
        <span key={index} className="ws-compose-chip">
          {recipient}
        </span>
      ))}
    </span>
  )
}

function fileName(uri: string): string {
  return decodeURIComponent(uri.split(/[/\\]/).pop() || uri)
}

function Attachments({ list }: { list?: string[] }) {
  if (list === undefined || list.length === 0) {
    return null
  }
  return (
    <div className="ws-compose-attachments">
      {list.map((uri, index) => (
        <span key={index} className="ws-compose-attachment">
          <Paperclip size={13} />
          {fileName(uri)}
        </span>
      ))}
    </div>
  )
}

/** Text as it shows in the compose sheet: HTML bodies without their tags. */
function plain(body: string | undefined): string {
  if (body === undefined) {
    return ''
  }
  if (!/<[a-z][\s\S]*>/i.test(body)) {
    return body
  }
  const parsed = new DOMParser().parseFromString(body, 'text/html')
  return parsed.body.innerText ?? parsed.body.textContent ?? ''
}

/** A card sheet, as iOS presents a compose view controller: below the status bar, the app peeking behind. */
function useCardTop(): number {
  const state = useSimState()
  return insets(state).top + 10
}

function IosMessage({ dialog, respond }: { dialog: Compose; respond: (result: DialogResult) => void }) {
  const [body, setBody] = useState(dialog.body ?? '')
  const top = useCardTop()
  return (
    <div className="ws-scrim ws-scrim-bottom">
      <div className="ws-compose ws-compose-ios" style={{ top }}>
        <div className="ws-compose-ios-nav">
          <span />
          <span className="ws-compose-ios-title">New Message</span>
          <button type="button" className="ws-compose-ios-link" onClick={() => respond({ button: 0 })}>
            Cancel
          </button>
        </div>
        <div className="ws-compose-row">
          <span className="ws-compose-label">To:</span>
          <Recipients list={dialog.recipients} />
        </div>
        <div className="ws-compose-thread" />
        <Attachments list={dialog.attachments} />
        <div className="ws-compose-ios-bar">
          <span className="ws-compose-ios-plus">
            <Plus size={18} />
          </span>
          <span className="ws-compose-ios-field">
            <textarea rows={1} placeholder="Text Message" value={body} onChange={(event) => setBody(event.target.value)} />
            <button type="button" className="ws-compose-ios-send" title="Send" aria-label="Send" disabled={body.trim() === '' && !dialog.attachments?.length} onClick={() => respond({ button: 1 })}>
              <ArrowUp size={16} strokeWidth={3} />
            </button>
          </span>
        </div>
      </div>
    </div>
  )
}

function IosMail({ dialog, respond }: { dialog: Compose; respond: (result: DialogResult) => void }) {
  const [subject, setSubject] = useState(dialog.subject ?? '')
  const [body, setBody] = useState(plain(dialog.body))
  const [closing, setClosing] = useState(false)
  const top = useCardTop()
  const copies = [...(dialog.ccRecipients ?? []), ...(dialog.bccRecipients ?? [])]
  return (
    <div className="ws-scrim ws-scrim-bottom">
      <div className="ws-compose ws-compose-ios" style={{ top }}>
        <div className="ws-compose-ios-nav">
          <button type="button" className="ws-compose-ios-link" onClick={() => setClosing(true)}>
            Cancel
          </button>
          <span className="ws-compose-ios-title">{subject || 'New Message'}</span>
          <button type="button" className="ws-compose-ios-send ws-compose-ios-send-large" title="Send" aria-label="Send" disabled={dialog.recipients.length === 0} onClick={() => respond({ button: 1 })}>
            <ArrowUp size={18} strokeWidth={3} />
          </button>
        </div>
        <div className="ws-compose-row">
          <span className="ws-compose-label">To:</span>
          <Recipients list={dialog.recipients} />
        </div>
        <div className="ws-compose-row">
          <span className="ws-compose-label">Cc/Bcc:</span>
          <Recipients list={copies} />
        </div>
        <div className="ws-compose-row">
          <span className="ws-compose-label">Subject:</span>
          <input className="ws-compose-input" value={subject} onChange={(event) => setSubject(event.target.value)} />
        </div>
        <textarea className="ws-compose-body" value={body} onChange={(event) => setBody(event.target.value)} />
        <Attachments list={dialog.attachments} />
        {closing && (
          <div className="ws-scrim ws-scrim-bottom" onClick={() => setClosing(false)}>
            <div className="ws-ios-sheet" onClick={(event) => event.stopPropagation()}>
              <div className="ws-ios-sheet-group">
                <button type="button" className="ws-ios-sheet-button ws-destructive" onClick={() => respond({ button: 0 })}>
                  Delete Draft
                </button>
                <button type="button" className="ws-ios-sheet-button" onClick={() => respond({ button: 2 })}>
                  Save Draft
                </button>
              </div>
              <button type="button" className="ws-ios-sheet-group ws-ios-sheet-button ws-bold" onClick={() => setClosing(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/** Android hands composing to another app, full screen under the status bar. */
function AndroidScreen({ children }: { children: ReactNode }) {
  const state = useSimState()
  const { top, bottom } = insets(state)
  return (
    <div className="ws-compose ws-compose-android" style={{ paddingTop: top, paddingBottom: bottom }}>
      {children}
    </div>
  )
}

function AndroidMessage({ dialog, respond }: { dialog: Compose; respond: (result: DialogResult) => void }) {
  const [body, setBody] = useState(dialog.body ?? '')
  return (
    <AndroidScreen>
      <div className="ws-compose-android-bar">
        <button type="button" className="ws-compose-android-icon" title="Back" aria-label="Back" onClick={() => respond({ button: 0 })}>
          <ArrowLeft size={22} />
        </button>
        <span className="ws-compose-android-title">{dialog.recipients.join(', ')}</span>
      </div>
      <div className="ws-compose-thread" />
      <Attachments list={dialog.attachments} />
      <div className="ws-compose-android-input">
        <span className="ws-compose-android-field">
          <textarea rows={1} placeholder="Text message" value={body} onChange={(event) => setBody(event.target.value)} />
        </span>
        <button type="button" className="ws-compose-android-send" title="Send" aria-label="Send" disabled={body.trim() === ''} onClick={() => respond({ button: 1 })}>
          <SendHorizontal size={20} />
        </button>
      </div>
    </AndroidScreen>
  )
}

function AndroidMail({ dialog, respond }: { dialog: Compose; respond: (result: DialogResult) => void }) {
  const [subject, setSubject] = useState(dialog.subject ?? '')
  const [body, setBody] = useState(plain(dialog.body))
  return (
    <AndroidScreen>
      <div className="ws-compose-android-bar">
        <button type="button" className="ws-compose-android-icon" title="Close" aria-label="Close" onClick={() => respond({ button: 0 })}>
          <X size={22} />
        </button>
        <span className="ws-compose-android-title">Compose</span>
        <button type="button" className="ws-compose-android-icon" title="Send" aria-label="Send" disabled={dialog.recipients.length === 0} onClick={() => respond({ button: 1 })}>
          <SendHorizontal size={20} />
        </button>
      </div>
      <div className="ws-compose-row">
        <span className="ws-compose-label">To</span>
        <Recipients list={dialog.recipients} />
      </div>
      {(dialog.ccRecipients?.length ?? 0) > 0 && (
        <div className="ws-compose-row">
          <span className="ws-compose-label">Cc</span>
          <Recipients list={dialog.ccRecipients!} />
        </div>
      )}
      {(dialog.bccRecipients?.length ?? 0) > 0 && (
        <div className="ws-compose-row">
          <span className="ws-compose-label">Bcc</span>
          <Recipients list={dialog.bccRecipients!} />
        </div>
      )}
      <div className="ws-compose-row">
        <input className="ws-compose-input" placeholder="Subject" value={subject} onChange={(event) => setSubject(event.target.value)} />
      </div>
      <textarea className="ws-compose-body" placeholder="Compose email" value={body} onChange={(event) => setBody(event.target.value)} />
      <Attachments list={dialog.attachments} />
    </AndroidScreen>
  )
}
