/// <reference types="vite/client" />

declare module 'virtual:web-sim/app-config' {
  export const mode: 'router' | 'entry'
  /** Root-relative, with a trailing slash: `/src/app/`. */
  export const routesDir: string | null
  export const routes: Record<string, unknown> | null
  export const loadEntry: (() => Promise<{ default?: unknown }>) | null
  /** expo-router, imported only by an app that uses it: an app without it has nothing to resolve. */
  export const loadRouter: (() => Promise<typeof import('expo-router')>) | null
}

declare module 'virtual:web-sim/sim-config' {
  import type { Device } from '../devices/types.ts'
  import type { AppInfo } from '../runtime/index.ts'
  import type { ShellPlugin } from '../plugin/types.ts'
  export const projectName: string
  export const appInfo: AppInfo
  export const devices: Device[]
  export const defaultDevice: string
  /** The shell modules of the plugins active for this app. */
  export const plugins: ShellPlugin[]
}
