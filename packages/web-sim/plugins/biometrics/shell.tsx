import { ScanSmileyIcon } from '@phosphor-icons/react'
import { Button, defineShellPlugin, Field, Log, Row, Segmented, Toggle, type PluginContext } from 'web-sim/shell'
import { type BiometricsState, deviceSensor, INITIAL_BIOMETRICS, SENSOR_LABELS, sensorOf } from './state.ts'

/** The prompt's buttons: 0 a match, 1 a failed match, 2 the user's cancel. */
const ANSWERS = { match: 0, fail: 1, cancel: 2 } as const

function answer(context: PluginContext<BiometricsState>, button: number) {
  const answered = context.answerDialog('biometric', { button })
  if (answered === 0) {
    context.set({ prompt: null })
    throw new Error('No biometric prompt is waiting')
  }
  return { answered }
}

export default defineShellPlugin<BiometricsState>({
  id: 'biometrics',
  title: 'Biometrics',
  icon: ScanSmileyIcon,
  initialState: INITIAL_BIOMETRICS,
  actions: {
    match: (context) => answer(context, ANSWERS.match),
    fail: (context) => answer(context, ANSWERS.fail),
    cancel: (context) => answer(context, ANSWERS.cancel),
  },
  setup: (context) => {
    // A scan set to match or fail answers the prompt once it has shown for a moment.
    const offPrompt = context.on('prompt', () => {
      const { next } = context.state()
      if (next !== 'ask') {
        setTimeout(() => context.answerDialog('biometric', { button: ANSWERS[next] }), 700)
      }
    })
    // `cancelAuthenticate`: the app takes the prompt down.
    const offCancel = context.on('cancel', () => context.answerDialog('biometric', { button: -1 }))
    return () => {
      offPrompt()
      offCancel()
    }
  },
  Panel: ({ state, set, run, sim }) => {
    const { platform } = sim.device
    const labels: Record<string, string> = SENSOR_LABELS[platform]
    const waiting = state.prompt !== null
    return (
      <>
        <Toggle label="Enrolled" checked={state.enrolled} onChange={(enrolled) => set({ enrolled })} />
        <Field label="Sensor">
          <Segmented
            label="Sensor"
            value={sensorOf(state, sim.device)}
            options={Object.entries(labels).map(([value, label]) => ({ value: value as keyof typeof labels & string, label }))}
            onChange={(sensor) => set({ sensor: sensor === deviceSensor(sim.device) ? null : (sensor as BiometricsState['sensor']) })}
          />
        </Field>
        <Field label="Next scan">
          <Segmented
            label="Next scan"
            value={state.next}
            options={[
              { value: 'ask', label: 'Ask' },
              { value: 'match', label: 'Match' },
              { value: 'fail', label: 'Fail' },
            ]}
            onChange={(next) => set({ next })}
          />
        </Field>
        <Field label="Prompt" value={waiting ? state.prompt || 'Waiting' : 'None'}>
          <Row>
            <Button disabled={!waiting} onClick={() => run('match')}>
              Match
            </Button>
            <Button disabled={!waiting} onClick={() => run('fail')}>
              Fail
            </Button>
            <Button disabled={!waiting} onClick={() => run('cancel')}>
              Cancel
            </Button>
          </Row>
        </Field>
        <Field label="Requests">
          <Log entries={state.log} />
        </Field>
      </>
    )
  },
})
