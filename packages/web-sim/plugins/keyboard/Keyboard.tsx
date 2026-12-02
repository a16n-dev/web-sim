import { type CSSProperties, type PointerEvent, type ReactNode, useEffect, useState, useSyncExternalStore } from 'react'
import type { Appearance } from 'web-sim/shell'
import type { KeyboardController, Live } from './controller.ts'
import {
  ArrowRightIcon,
  ArrowUpIcon,
  CheckmarkIcon,
  DeleteIcon,
  EmojiIcon,
  MaterialApps,
  MaterialArrow,
  MaterialBackspace,
  MaterialCheck,
  MaterialClipboard,
  MaterialEmoji,
  MaterialGif,
  MaterialMic,
  MaterialNext,
  MaterialReturn,
  MaterialSearch,
  MaterialSend,
  MaterialSettings,
  MaterialShift,
  MaterialSticker,
  MicIcon,
  ReturnIcon,
  SearchIcon,
  ShiftIcon,
} from './icons.tsx'
import type { KeyboardLayout, KeySpec } from './layouts/index.ts'
import type { FieldConfig, KeyboardState, ReturnKeyType } from './state.ts'
import { TIMING } from './state.ts'
import { currentWord, suggestionsFor } from './suggestions.ts'
import './keyboard.css'

/** The iOS key popup's shape, in points at portrait size. */
const POPUP = { overhang: 11, headHeight: 52, headRise: 58, headCornerRadius: 11, screenMargin: 1 }

/**
 * The drawn keyboard, at the bottom of the screen. It slides in while the plugin's state says `shown`, and stays
 * drawn until it has slid out. Presses on it never take the focus from the app's field.
 */
export function KeyboardView({ controller, state, layout, appearance }: { controller: KeyboardController; state: KeyboardState; layout: KeyboardLayout; appearance: { device: Appearance; app: Appearance } }) {
  const live = useSyncExternalStore(controller.subscribe, controller.getLive)
  const timing = TIMING[layout.platform]
  const [present, setPresent] = useState(state.shown)
  const [entered, setEntered] = useState(state.shown)

  useEffect(() => {
    if (state.shown) {
      setPresent(true)
      // Drawn off the screen for a frame first, so it slides in.
      let frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => setEntered(true))
      })
      return () => cancelAnimationFrame(frame)
    }
    setEntered(false)
    const timer = setTimeout(() => setPresent(false), timing.drawnMs)
    return () => clearTimeout(timer)
  }, [state.shown, timing.drawnMs])

  if (!present) {
    return null
  }
  const config = controller.fieldConfig()
  // iOS draws its keyboard in the app's window, so it takes the app's appearance unless the field pins one. Gboard is
  // its own app, themed by the device's setting whatever the app or field ask.
  const scheme = layout.platform === 'ios' ? (config.appearance === 'default' ? appearance.app : config.appearance) : appearance.device
  const visible = state.shown && entered
  const pressedKey = live.pressed === null ? undefined : layout.keys.find((key) => key.id === live.pressed)
  const style = {
    width: layout.width,
    height: layout.height,
    transform: visible ? 'translateY(0)' : `translateY(${layout.height + 8}px)`,
    transitionDuration: `${timing.drawnMs}ms`,
    transitionTimingFunction: timing.curve,
    '--wsk-scale': layout.scale,
  } as CSSProperties
  const keep = (event: { preventDefault(): void }) => event.preventDefault()
  return (
    <div
      className={`wsk-keyboard wsk-${layout.platform}`}
      data-scheme={scheme}
      data-testid="web-sim-keyboard"
      style={style}
      onPointerDown={keep}
      onMouseDown={keep}
      onTouchStart={keep}
      onContextMenu={keep}
    >
      <div className="wsk-panel" />
      {layout.strip !== null && <Strip controller={controller} layout={layout} live={live} config={config} state={state} />}
      {layout.keys.map((key) => (
        <Key key={key.id} controller={controller} spec={key} state={state} config={config} layout={layout} pressed={live.pressed === key.id} />
      ))}
      {pressedKey?.popup === true && (layout.platform === 'ios' ? <IosPopup spec={pressedKey} state={state} layout={layout} /> : <AndroidPopup spec={pressedKey} state={state} />)}
    </div>
  )
}

type KeyProps = { controller: KeyboardController; spec: KeySpec; state: KeyboardState; config: FieldConfig; layout: KeyboardLayout; pressed: boolean }

function Key({ controller, spec, state, config, layout, pressed }: KeyProps) {
  const accent = spec.tone === 'accent' || (layout.platform === 'ios' && spec.action.kind === 'return' && isAccentReturn(config.returnKeyType))
  const className = [
    'wsk-key',
    `wsk-key-${accent ? 'accent' : spec.tone}`,
    layout.numberPad ? 'wsk-key-number-pad' : '',
    pressed && !(spec.popup && layout.platform === 'ios') ? 'wsk-key-pressed' : '',
  ]
    .filter(Boolean)
    .join(' ')
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    controller.press(spec.id)
  }
  return (
    <div
      className={className}
      data-key={spec.id}
      style={{ left: spec.x, top: spec.y, width: spec.width, height: spec.height, borderRadius: spec.radius }}
      onPointerDown={onPointerDown}
      onPointerUp={() => controller.release(spec.id)}
      onPointerCancel={() => controller.cancel()}
    >
      {layout.platform === 'ios' ? <IosFace spec={spec} state={state} config={config} numberPad={layout.numberPad} /> : <AndroidFace spec={spec} state={state} config={config} />}
    </div>
  )
}

function letterLabel(spec: KeySpec, state: KeyboardState): { text: string; upper: boolean } {
  if (spec.action.kind !== 'letter') {
    return { text: spec.label ?? '', upper: false }
  }
  const upper = state.shift !== 'off'
  return { text: upper ? spec.action.char.toUpperCase() : spec.action.char, upper }
}

function Icon({ children }: { children: ReactNode }) {
  return <span className="wsk-icon">{children}</span>
}

function IosFace({ spec, state, config, numberPad }: { spec: KeySpec; state: KeyboardState; config: FieldConfig; numberPad: boolean }) {
  const { action } = spec
  switch (action.kind) {
    case 'letter': {
      const { text, upper } = letterLabel(spec, state)
      return <span className={upper ? 'wsk-label wsk-letter-upper' : 'wsk-label wsk-letter-lower'}>{text}</span>
    }
    case 'char':
      if (numberPad) {
        return spec.tone === 'bare' ? (
          <span className="wsk-label wsk-pad-symbol">{spec.label}</span>
        ) : (
          <>
            <span className="wsk-label wsk-pad-digit">{spec.label}</span>
            {spec.subLabel !== undefined && <span className="wsk-label wsk-pad-letters">{spec.subLabel}</span>}
          </>
        )
      }
      return <span className="wsk-label wsk-character">{spec.label}</span>
    case 'layer':
      return <span className={spec.label === '#+=' ? 'wsk-label wsk-layer-small' : 'wsk-label wsk-layer'}>{spec.label}</span>
    case 'shift':
      return <Icon>{<ShiftIcon state={state.shift} />}</Icon>
    case 'delete':
      return <Icon>{<DeleteIcon />}</Icon>
    case 'return':
      return <Icon>{iosReturnIcon(config.returnKeyType)}</Icon>
    case 'emoji':
      return <Icon>{<EmojiIcon />}</Icon>
    case 'dictation':
      return <Icon>{<MicIcon />}</Icon>
    case 'space':
      return null
  }
}

function AndroidFace({ spec, state, config }: { spec: KeySpec; state: KeyboardState; config: FieldConfig }) {
  const { action } = spec
  switch (action.kind) {
    case 'letter':
    case 'char': {
      const { text } = letterLabel(spec, state)
      return (
        <>
          <span className={spec.subLabel !== undefined ? 'wsk-label wsk-pad-digit' : 'wsk-label wsk-character'}>{text}</span>
          {spec.subLabel !== undefined && <span className="wsk-label wsk-pad-letters">{spec.subLabel}</span>}
          {spec.hint !== undefined && <span className="wsk-hint">{spec.hint}</span>}
        </>
      )
    }
    case 'layer':
      return <span className="wsk-label wsk-layer">{spec.label}</span>
    case 'shift':
      return <Icon>{<MaterialShift state={state.shift} />}</Icon>
    case 'delete':
      return <Icon>{<MaterialBackspace />}</Icon>
    case 'return':
      return <Icon>{androidReturnIcon(config)}</Icon>
    case 'emoji':
      return <Icon>{<MaterialEmoji />}</Icon>
    case 'dictation':
      return <Icon>{<MaterialMic />}</Icon>
    case 'space':
      return spec.width < 120 ? <span className="wsk-label wsk-space-bar">␣</span> : null
  }
}

function isAccentReturn(type: ReturnKeyType): boolean {
  return type === 'search' || type === 'go' || type === 'send' || type === 'done'
}

function iosReturnIcon(type: ReturnKeyType) {
  switch (type) {
    case 'search':
      return <SearchIcon />
    case 'go':
      return <ArrowRightIcon />
    case 'send':
      return <ArrowUpIcon />
    case 'done':
      return <CheckmarkIcon />
    case 'default':
    case 'next':
      return <ReturnIcon />
  }
}

function androidReturnIcon(config: FieldConfig) {
  switch (config.returnKeyType) {
    case 'search':
      return <MaterialSearch />
    case 'go':
      return <MaterialArrow />
    case 'send':
      return <MaterialSend />
    case 'done':
      return <MaterialCheck />
    case 'next':
      return <MaterialNext />
    case 'default':
      return config.multiline ? <MaterialReturn /> : <MaterialCheck />
  }
}

function Strip({ controller, layout, live, config, state }: { controller: KeyboardController; layout: KeyboardLayout; live: Live; config: FieldConfig; state: KeyboardState }) {
  const strip = layout.strip!
  const android = layout.platform === 'android'
  const showSuggestions = state.suggestions && config.suggestions && (!android || currentWord(live.textBefore) !== '')
  if (!showSuggestions) {
    return android ? <Toolbar layout={layout} /> : null
  }
  const suggestions = suggestionsFor(live.textBefore, layout.platform)
  const width = strip.width / 3
  const centerY = strip.y + strip.height / 2 - (android ? 0 : 1)
  return (
    <>
      {[0, 1, 2].map((index) => {
        const suggestion = suggestions[index]
        return (
          <div
            key={index}
            className={android && index === 1 ? 'wsk-suggestion wsk-suggestion-best' : 'wsk-suggestion'}
            style={{ left: strip.x + index * width, width, top: centerY }}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => suggestion !== undefined && controller.applySuggestion(suggestion)}
          >
            {suggestion?.label}
          </div>
        )
      })}
      {[1, 2].map((index) => (
        <div key={index} className="wsk-suggestion-divider" style={{ left: strip.x + index * width, top: centerY - 11, height: 22 }} />
      ))}
    </>
  )
}

/** Gboard's toolbar, where the suggestions go while there are none. */
function Toolbar({ layout }: { layout: KeyboardLayout }) {
  const strip = layout.strip!
  const icons = [<MaterialApps />, <MaterialSticker />, <MaterialGif />, <MaterialClipboard />, <MaterialSettings />, <MaterialMic />]
  const cell = strip.width / icons.length
  return (
    <>
      {icons.map((icon, index) => (
        <span key={index} className="wsk-tool" style={{ left: strip.x + index * cell, width: cell, top: strip.y, height: strip.height }}>
          {icon}
        </span>
      ))}
    </>
  )
}

function IosPopup({ spec, state, layout }: { spec: KeySpec; state: KeyboardState; layout: KeyboardLayout }) {
  const s = layout.scale
  const overhang = POPUP.overhang * s
  const keyLeft = spec.x
  const keyRight = spec.x + spec.width
  const keyTop = spec.y
  const keyBottom = keyTop + spec.height
  const headWidth = spec.width + overhang * 2
  const headLeft = Math.min(Math.max(keyLeft - overhang, POPUP.screenMargin), layout.width - POPUP.screenMargin - headWidth)
  const headRight = headLeft + headWidth
  const headHeight = POPUP.headHeight * s
  const headTop = keyTop - POPUP.headRise * s
  const headBottom = headTop + headHeight
  const r = POPUP.headCornerRadius * s
  const keyRadius = spec.radius
  const neckTop = headBottom - 4 * s
  const neckBottom = keyTop + 12 * s
  const path = [
    `M ${headLeft + r} ${headTop}`,
    `H ${headRight - r}`,
    `Q ${headRight} ${headTop} ${headRight} ${headTop + r}`,
    `V ${neckTop}`,
    `C ${headRight} ${neckTop + 10 * s} ${keyRight} ${neckBottom - 12 * s} ${keyRight} ${neckBottom}`,
    `V ${keyBottom - keyRadius}`,
    `Q ${keyRight} ${keyBottom} ${keyRight - keyRadius} ${keyBottom}`,
    `H ${keyLeft + keyRadius}`,
    `Q ${keyLeft} ${keyBottom} ${keyLeft} ${keyBottom - keyRadius}`,
    `V ${neckBottom}`,
    `C ${keyLeft} ${neckBottom - 12 * s} ${headLeft} ${neckTop + 10 * s} ${headLeft} ${neckTop}`,
    `V ${headTop + r}`,
    `Q ${headLeft} ${headTop} ${headLeft + r} ${headTop}`,
    'Z',
  ].join(' ')
  const { text, upper } = letterLabel(spec, state)
  const lower = spec.action.kind === 'letter' && !upper
  return (
    <>
      <svg className="wsk-popup" width={layout.width} height={layout.height} viewBox={`0 0 ${layout.width} ${layout.height}`}>
        <path d={path} />
      </svg>
      <span className={lower ? 'wsk-popup-label wsk-popup-label-lower' : 'wsk-popup-label'} style={{ left: (headLeft + headRight) / 2, top: headTop + headHeight / 2 }}>
        {text}
      </span>
    </>
  )
}

/** Gboard's key preview: the key's character in a bubble over it. */
function AndroidPopup({ spec, state }: { spec: KeySpec; state: KeyboardState }) {
  const { text } = letterLabel(spec, state)
  const height = spec.height * 1.15
  return (
    <span className="wsk-preview" style={{ left: spec.x - 2, width: spec.width + 4, top: spec.y - height - 6, height }}>
      {text}
    </span>
  )
}
