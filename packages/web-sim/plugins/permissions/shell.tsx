import { ShieldCheckIcon } from '@phosphor-icons/react'
import { app } from 'web-sim/runtime'
import { defineShellPlugin, ListItem, List, Select } from 'web-sim/shell'
import { INITIAL_PERMISSIONS, PERMISSIONS, type PermissionsState } from './state.ts'

const STATUSES = [
  { value: 'undetermined', label: 'Not asked' },
  { value: 'granted', label: 'Allowed' },
  { value: 'denied', label: 'Denied' },
] as const

export default defineShellPlugin<PermissionsState>({
  id: 'permissions',
  title: 'Permissions',
  icon: ShieldCheckIcon,
  initialState: INITIAL_PERMISSIONS,
  // A permission changing is worth seeing in the plain `web-sim logs`.
  logState: 'info',
  actions: {
    /** Every permission back to not asked, as the toolbar's reset does. */
    reset: (context) => context.set(INITIAL_PERMISSIONS),
    grantAll: (context) => context.set(Object.fromEntries(Object.keys(INITIAL_PERMISSIONS).map((kind) => [kind, 'granted'])) as PermissionsState),
  },
  Panel: ({ state, set, sim }) => {
    const dependencies = app().dependencies ?? []
    const shown = PERMISSIONS.filter(
      (permission) =>
        (permission.platform === undefined || permission.platform === sim.device.platform) &&
        (dependencies.length === 0 || permission.packages.some((name) => dependencies.includes(name))),
    )
    return (
      <List empty="No permissions">
        {shown.map((permission) => (
          <ListItem
            key={permission.kind}
            title={permission.label}
            actions={
              <Select
                label={permission.label}
                value={state[permission.kind]}
                options={[...STATUSES]}
                onChange={(status) => set({ [permission.kind]: status } as Partial<PermissionsState>)}
              />
            }
          />
        ))}
      </List>
    )
  },
})
