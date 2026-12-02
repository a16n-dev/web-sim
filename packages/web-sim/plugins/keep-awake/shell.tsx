import { CoffeeIcon } from '@phosphor-icons/react'
import { Button, defineShellPlugin, Field, Row, Select } from 'web-sim/shell'
import { INITIAL_KEEP_AWAKE, type KeepAwakeState } from './state.ts'

/** How long the screen stays dimmed before it goes black. */
const DIM_MS = 5000

const AUTO_LOCK = [
  { value: '0', label: 'Never' },
  { value: '15', label: '15 seconds' },
  { value: '30', label: '30 seconds' },
  { value: '60', label: '1 minute' },
  { value: '120', label: '2 minutes' },
  { value: '300', label: '5 minutes' },
]

const SCREEN = { on: 'On', dim: 'Dimmed', off: 'Off' } as const

/** Where the screen should be now: on while a tag is held or auto-lock is off, else by how long it has sat idle. */
function screenNow(state: KeepAwakeState, now: number): KeepAwakeState['screen'] {
  if (state.tags.length > 0 || state.autoLock === 0) {
    return state.screen === 'off' ? 'off' : 'on'
  }
  const idle = now - state.idleSince
  return idle >= state.autoLock * 1000 + DIM_MS ? 'off' : idle >= state.autoLock * 1000 ? 'dim' : state.screen === 'off' ? 'off' : 'on'
}

export default defineShellPlugin<KeepAwakeState>({
  id: 'keep-awake',
  title: 'Keep awake',
  icon: CoffeeIcon,
  initialState: INITIAL_KEEP_AWAKE,
  screen: (state) => (state.screen === 'off' ? { filter: 'brightness(0)', blockInput: true } : state.screen === 'dim' ? { filter: 'brightness(0.35)' } : {}),
  onPress: (context) => context.set({ screen: 'on', idleSince: Date.now() }),
  actions: {
    /** Wakes the screen, as a press does. */
    wake: (context) => {
      context.set({ screen: 'on', idleSince: Date.now() })
      return context.state()
    },
    /** Locks the screen now: black until a press. */
    lock: (context) => {
      context.set({ screen: 'off' })
      return context.state()
    },
  },
  setup: (context) => {
    context.set({ screen: 'on', idleSince: Date.now() })
    const timer = setInterval(() => {
      const screen = screenNow(context.state(), Date.now())
      if (screen !== context.state().screen) {
        context.set({ screen })
      }
    }, 500)
    return () => clearInterval(timer)
  },
  Panel: ({ state, set, run }) => (
    <>
      <Field label="Kept awake by app" value={state.tags.length > 0 ? 'Yes' : 'No'}>
        {state.tags.length > 0 && <span className="wsp-value">{state.tags.join(', ')}</span>}
      </Field>
      <Field label="Auto-lock">
        <Select label="Auto-lock" value={String(state.autoLock)} options={AUTO_LOCK} onChange={(value) => set({ autoLock: Number(value), idleSince: Date.now() })} />
      </Field>
      <Field label="Screen" value={SCREEN[state.screen]}>
        <Row>
          {state.screen === 'on' ? (
            <Button title="Lock the screen" onClick={() => run('lock')}>
              Lock
            </Button>
          ) : (
            <Button title="Wake the screen" onClick={() => run('wake')}>
              Wake
            </Button>
          )}
        </Row>
      </Field>
    </>
  ),
})
