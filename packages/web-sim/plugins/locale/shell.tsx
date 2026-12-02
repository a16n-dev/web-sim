import { ArrowDownIcon, ArrowUpIcon, GlobeIcon, XIcon } from '@phosphor-icons/react'
import { defineShellPlugin, Field, IconButton, List, ListItem, Segmented, Select } from 'web-sim/shell'
import {
  formattingTag,
  regionFirstWeekday,
  regionMeasurementSystem,
  regionTemperatureUnit,
  regionUses24hourClock,
  REGIONS,
} from './locale.ts'
import { COMMON_LANGUAGES, INITIAL_LOCALE, type LocaleState } from './state.ts'

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MEASUREMENT = { metric: 'Metric', us: 'US', uk: 'UK' } as const
const TEMPERATURE = { celsius: '°C', fahrenheit: '°F' } as const

function displayName(type: 'language' | 'region', code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type }).of(code) ?? code
  } catch {
    return code
  }
}

function timeZones(current: string): string[] {
  const zones = (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone') ?? []
  return zones.includes(current) ? zones : [current, ...zones]
}

function phoneTime(state: LocaleState): string {
  try {
    return new Date().toLocaleString(formattingTag(state), {
      timeZone: state.timeZone,
      dateStyle: 'medium',
      timeStyle: 'short',
      ...(state.clock === 'auto' ? {} : { hourCycle: state.clock === '24' ? 'h23' : 'h12' }),
    })
  } catch {
    return '—'
  }
}

function move<T>(list: T[], from: number, to: number): T[] {
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

export default defineShellPlugin<LocaleState>({
  id: 'locale',
  title: 'Language & Region',
  icon: GlobeIcon,
  initialState: INITIAL_LOCALE,
  Panel: ({ state, set }) => {
    const { languages } = state
    const addable = COMMON_LANGUAGES.filter((tag) => !languages.includes(tag))
    const regions = REGIONS.includes(state.region) ? REGIONS : [state.region, ...REGIONS]
    return (
      <>
        <Field label="Languages">
          <List>
            {languages.map((tag, index) => (
              <ListItem
                key={tag}
                title={displayName('language', tag)}
                detail={tag}
                actions={
                  <>
                    <IconButton icon={ArrowUpIcon} title={`Move ${tag} up`} disabled={index === 0} onClick={() => set({ languages: move(languages, index, index - 1) })} />
                    <IconButton
                      icon={ArrowDownIcon}
                      title={`Move ${tag} down`}
                      disabled={index === languages.length - 1}
                      onClick={() => set({ languages: move(languages, index, index + 1) })}
                    />
                    <IconButton icon={XIcon} title={`Remove ${tag}`} disabled={languages.length === 1} onClick={() => set({ languages: languages.filter((other) => other !== tag) })} />
                  </>
                }
              />
            ))}
          </List>
          <Select
            label="Add language"
            value=""
            options={[{ value: '', label: 'Add language…' }, ...addable.map((tag) => ({ value: tag, label: `${displayName('language', tag)} (${tag})` }))]}
            onChange={(tag) => tag !== '' && set({ languages: [...languages, tag] })}
          />
        </Field>
        <Field label="Region">
          <Select label="Region" value={state.region} options={regions.map((code) => ({ value: code, label: `${displayName('region', code)} (${code})` }))} onChange={(region) => set({ region })} />
        </Field>
        <Field label="Time zone" value={phoneTime(state)}>
          <Select label="Time zone" value={state.timeZone} options={timeZones(state.timeZone).map((zone) => ({ value: zone, label: zone.replace(/_/g, ' ') }))} onChange={(timeZone) => set({ timeZone })} />
        </Field>
        <Field label="Clock">
          <Segmented
            label="Clock"
            value={state.clock}
            options={[
              { value: 'auto', label: `Region · ${regionUses24hourClock(state) ? '24h' : '12h'}` },
              { value: '12', label: '12-hour' },
              { value: '24', label: '24-hour' },
            ]}
            onChange={(clock) => set({ clock })}
          />
        </Field>
        <Field label="Measurement system">
          <Select
            label="Measurement system"
            value={state.measurementSystem}
            options={[
              { value: 'auto', label: `Region · ${MEASUREMENT[regionMeasurementSystem(state.region)]}` },
              { value: 'metric', label: 'Metric' },
              { value: 'us', label: 'US' },
              { value: 'uk', label: 'UK' },
            ]}
            onChange={(measurementSystem) => set({ measurementSystem })}
          />
        </Field>
        <Field label="Temperature">
          <Segmented
            label="Temperature"
            value={state.temperatureUnit}
            options={[
              { value: 'auto', label: `Region · ${TEMPERATURE[regionTemperatureUnit(state.region)]}` },
              { value: 'celsius', label: '°C' },
              { value: 'fahrenheit', label: '°F' },
            ]}
            onChange={(temperatureUnit) => set({ temperatureUnit })}
          />
        </Field>
        <Field label="First day of week">
          <Select
            label="First day of week"
            value={String(state.firstWeekday)}
            options={[
              { value: '0', label: `Region · ${WEEKDAYS[regionFirstWeekday(state) - 1]}` },
              ...WEEKDAYS.map((day, index) => ({ value: String(index + 1), label: day })),
            ]}
            onChange={(day) => set({ firstWeekday: Number(day) })}
          />
        </Field>
      </>
    )
  },
})
