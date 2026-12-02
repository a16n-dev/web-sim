import { KeyboardIcon } from '@phosphor-icons/react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Button, defineShellPlugin, Field, type OverlayProps, type PanelProps, type PluginContext, Row, Slider, TextField, Toggle } from 'web-sim/shell'
import { KeyboardController, sleep } from './controller.ts'
import { KeyboardView } from './Keyboard.tsx'
import { INITIAL_KEYBOARD, type KeyboardState, TIMING } from './state.ts'
import { typeText } from './typing.ts'

/** The shell keeps one keyboard; it is made when the shell starts (`setup`). */
let controller: KeyboardController | null = null

function keyboardFor(context: PluginContext<KeyboardState>): KeyboardController {
  controller ??= new KeyboardController(context)
  return controller
}

async function typeInto(keyboard: KeyboardController, text: string, speed?: number): Promise<KeyboardState> {
  const state = keyboard.state()
  // Typing starts once the keyboard has slid in.
  const elapsed = performance.now() - keyboard.shownAt
  const drawn = TIMING[keyboard.platform()].drawnMs
  if (state.shown && elapsed < drawn) {
    await sleep(drawn - elapsed + 80)
  }
  await typeText(keyboard, text, { wordsPerMinute: speed ?? state.wordsPerMinute, stopped: () => keyboard.state().field === null })
  return keyboard.state()
}

const KEY_NAMES: Record<string, string> = {
  enter: 'return',
  backspace: 'delete',
  ' ': 'space',
  '123': 'layer:numbers',
  numbers: 'layer:numbers',
  symbols: 'layer:symbols',
  abc: 'layer:letters',
  letters: 'layer:letters',
}

export default defineShellPlugin<KeyboardState>({
  id: 'keyboard',
  title: 'Keyboard',
  icon: KeyboardIcon,
  initialState: INITIAL_KEYBOARD,
  setup: (context) => keyboardFor(context).attach(),
  actions: {
    /** Types `text` into the focused field through the keyboard, at `speed` words per minute. */
    type: (context, args) => {
      const { text, speed } = args as { text: string; speed?: number }
      if (context.state().field === null) {
        throw new Error('No text field is focused')
      }
      return typeInto(keyboardFor(context), String(text), speed)
    },
    /** Blurs the focused field, which puts the keyboard away. */
    dismiss: (context) => {
      keyboardFor(context).dismiss()
    },
    /** Presses one key: `return`, `delete`, `shift`, `space`, `numbers`, `symbols`, `letters`, or a character. */
    press: async (context, args) => {
      const { key } = args as { key: string }
      const keyboard = keyboardFor(context)
      const name = KEY_NAMES[key.toLowerCase()] ?? key
      const id = [name, `letter:${name.toLowerCase()}`, `char:${name}`].find((candidate) => keyboard.findKey(candidate) !== undefined)
      if (id === undefined) {
        const keys = keyboard.layout().keys.map((spec) => spec.id)
        throw new Error(`No key '${key}' on the keyboard now. Keys: ${keys.join(', ')}`)
      }
      await keyboard.tap(id, 80)
      return context.state()
    },
  },
  Overlay: KeyboardOverlay,
  Panel: KeyboardPanel,
})

function KeyboardOverlay({ state, context, sim }: OverlayProps<KeyboardState>) {
  const keyboard = keyboardFor(context)
  const layout = keyboard.layout(sim)
  // A rotation, or a setting that changes the keyboard's height, moves it as the device does.
  useEffect(() => keyboard.sync(), [keyboard, layout.height, state.showOnFocus])
  return <KeyboardView controller={keyboard} state={state} layout={layout} appearance={{ device: sim.appearance, app: sim.appAppearance }} />
}

/** The panel's buttons keep the app's field focused, as the keyboard's own keys do. */
const keepFocus = (event: { preventDefault(): void }) => event.preventDefault()

function KeyboardPanel({ state, set, run, sim }: PanelProps<KeyboardState>) {
  const [text, setText] = useState('Hello from web-sim')
  const keyboard = controller
  const armed = useSyncExternalStore(keyboard?.subscribe ?? noSubscribe, () => keyboard?.isArmed() ?? false)
  const field = state.field
  const type = () => {
    if (keyboard === null) {
      return
    }
    if (armed) {
      keyboard.arm(null)
    } else if (field === null) {
      // Typing waits for the next field the app focuses: the text box above took the focus from the app.
      keyboard.arm((focused) => void typeInto(focused, text))
    } else {
      void Promise.resolve(run('type', { text })).catch(() => undefined)
    }
  }
  return (
    <>
      <Field label="Field" value={field === null ? 'None' : `${field.keyboardType} · ${field.returnKeyType}`} />
      <Field label="Keyboard" value={state.shown ? `${Math.round(state.height)} pt · ${state.layer}` : 'Hidden'} />
      <Toggle label="Show on focus" checked={state.showOnFocus} onChange={(showOnFocus) => set({ showOnFocus })} />
      <Toggle label="Suggestions" checked={state.suggestions} onChange={(suggestions) => set({ suggestions })} />
      {sim.device.platform === 'android' && <Toggle label="Number row" checked={state.numberRow} onChange={(numberRow) => set({ numberRow })} />}
      <Field label="Typing speed" value={`${state.wordsPerMinute} wpm`}>
        <Slider label="Typing speed" value={state.wordsPerMinute} min={15} max={150} step={5} onChange={(wordsPerMinute) => set({ wordsPerMinute })} />
      </Field>
      <Field label="Type">
        <TextField label="Text to type" value={text} onChange={setText} />
      </Field>
      <div onMouseDown={keepFocus}>
        <Row>
          <Button title={armed ? 'Stop waiting for a field' : 'Type into the focused field, or the next one focused'} onClick={type}>
            {armed ? 'Cancel' : 'Type'}
          </Button>
          <Button title="Dismiss the keyboard" onClick={() => run('dismiss')}>
            Dismiss
          </Button>
        </Row>
      </div>
    </>
  )
}

const noSubscribe = () => () => undefined
