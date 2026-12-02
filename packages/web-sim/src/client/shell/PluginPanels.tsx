import { ArrowCounterClockwiseIcon, CaretRightIcon } from '@phosphor-icons/react'
import { useState, useSyncExternalStore } from 'react'
import type { ShellPlugin } from '../../plugin/types.ts'
import type { SimState } from '../../runtime/index.ts'
import { USER } from './events.ts'
import type { PluginStore } from './plugins.ts'

const COLLAPSED_KEY = 'web-sim:panels-collapsed'

/**
 * The side panel: a section per plugin that has a panel and applies to the device's platform.
 */
export function PluginPanels({ store, sim }: { store: PluginStore; sim: SimState }) {
  const [collapsed, setCollapsed] = useState<string[]>(() => readCollapsed())
  const shown = store.plugins.filter(
    (plugin) => plugin.Panel !== undefined && (plugin.platforms === undefined || plugin.platforms.includes(sim.device.platform)),
  )
  const toggle = (id: string) => {
    const next = collapsed.includes(id) ? collapsed.filter((other) => other !== id) : [...collapsed, id]
    setCollapsed(next)
    try {
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next))
    } catch {
      // Storage blocked.
    }
  }
  return (
    <aside className="ws-panels" aria-label="Plugins">
      {shown.map((plugin) => (
        <PanelSection key={plugin.id} plugin={plugin} store={store} sim={sim} open={!collapsed.includes(plugin.id)} onToggle={() => toggle(plugin.id)} />
      ))}
    </aside>
  )
}

function PanelSection({
  plugin,
  store,
  sim,
  open,
  onToggle,
}: {
  plugin: ShellPlugin
  store: PluginStore
  sim: SimState
  open: boolean
  onToggle: () => void
}) {
  const subscribe = (listener: () => void) => store.subscribe(plugin.id, listener)
  const state = useSyncExternalStore(subscribe, () => store.get(plugin.id)!)
  const { Panel, icon: Icon } = plugin
  // What the panel changes is the user's.
  const context = store.context(plugin, USER)
  return (
    <section className="ws-panel" data-plugin={plugin.id}>
      <header className="ws-panel-head">
        <button type="button" className="ws-panel-title" onClick={onToggle} aria-expanded={open} data-tooltip={open ? `Collapse ${plugin.title}` : `Expand ${plugin.title}`}>
          <CaretRightIcon size={14} className={open ? 'ws-panel-chevron ws-panel-chevron-open' : 'ws-panel-chevron'} />
          {Icon !== undefined && <Icon size={14} />}
          <span>{plugin.title}</span>
        </button>
        <button type="button" className="ws-icon-button ws-panel-reset" onClick={() => store.reset(plugin.id)} data-tooltip={`Reset ${plugin.title}`} aria-label={`Reset ${plugin.title}`}>
          <ArrowCounterClockwiseIcon size={13} />
        </button>
      </header>
      {open && Panel !== undefined && (
        <div className="ws-panel-body">
          <Panel state={state} set={context.set} emit={context.emit} run={(action, args) => store.run(plugin.id, action, args)} sim={sim} />
        </div>
      )}
    </section>
  )
}

function readCollapsed(): string[] {
  try {
    return JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]') as string[]
  } catch {
    return []
  }
}
