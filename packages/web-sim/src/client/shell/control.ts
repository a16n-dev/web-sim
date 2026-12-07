import type { ControlCommand, ControlReply, ScreenshotResult } from '../../node/control.ts'
import type { Appearance, Orientation } from '../../devices/types.ts'
import type { Origin } from './events.ts'
import type { HostStore } from './host.ts'
import { captureScreen } from './screenshot.ts'

/**
 * Answers the CLI's commands, which the dev server relays over its websocket.
 */
export function listenForControl(host: HostStore): void {
  const hot = import.meta.hot
  if (hot === undefined) {
    return
  }
  // The server sends each command to one tab, the one used last, so a command runs once however many tabs are open.
  const announce = () => hot.send('web-sim:shell', { tab: host.events.tab })
  announce()
  hot.on('vite:ws:connect', announce)
  window.addEventListener('focus', announce)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && announce())
  // Events still waiting for their batch go before the page does.
  window.addEventListener('pagehide', host.events.flush)

  hot.on('web-sim:control', async ({ id, command, cause }: { id: number; command: ControlCommand; cause?: string }) => {
    let reply: ControlReply
    try {
      reply = { id, ok: true, result: await perform(host, command, { actor: 'cli', cause }) }
    } catch (error) {
      reply = { id, ok: false, error: error instanceof Error ? error.message : String(error) }
    }
    hot.send('web-sim:control-reply', reply)
  })
}

function simState(host: HostStore) {
  const { device, orientation, appearance } = host.getState()
  return { device: device.id, platform: device.platform, orientation, appearance, width: device.screen.width, height: device.screen.height }
}

async function perform(host: HostStore, command: ControlCommand, origin: Origin): Promise<unknown> {
  const { plugins } = host
  switch (command.type) {
    case 'plugins':
      return plugins.plugins.map((plugin) => ({ id: plugin.id, title: plugin.title, actions: Object.keys(plugin.actions ?? {}), state: plugins.get(plugin.id) }))
    case 'state':
      if (command.plugin === 'sim') {
        return simState(host)
      }
      if (command.plugin !== undefined) {
        const state = plugins.get(command.plugin)
        if (state === undefined) {
          throw new Error(`No plugin '${command.plugin}'. Loaded: sim, ${plugins.plugins.map((plugin) => plugin.id).join(', ')}`)
        }
        return state
      }
      return { sim: simState(host), ...Object.fromEntries(plugins.plugins.map((plugin) => [plugin.id, plugins.get(plugin.id)])) }
    case 'set':
      if (command.plugin === 'sim') {
        const { device, orientation, appearance, width, height } = command.patch as {
          device?: string
          orientation?: Orientation
          appearance?: Appearance
          width?: number
          height?: number
        }
        // Checked before anything changes, so a bad value leaves the simulator as it was.
        if (orientation !== undefined && orientation !== 'portrait' && orientation !== 'landscape') {
          throw new Error(`No orientation '${orientation}'. Orientations: portrait, landscape`)
        }
        if (appearance !== undefined && appearance !== 'light' && appearance !== 'dark') {
          throw new Error(`No appearance '${appearance}'. Appearances: light, dark`)
        }
        if (device !== undefined) {
          if (!host.devices.some((candidate) => candidate.id === device)) {
            throw new Error(`No device '${device}'. Devices: ${host.devices.map((candidate) => candidate.id).join(', ')}`)
          }
          host.setDevice(device, origin)
        }
        if (orientation !== undefined) {
          host.setOrientation(orientation, origin)
        }
        if (appearance !== undefined) {
          host.setAppearance(appearance, origin)
        }
        if (width !== undefined || height !== undefined) {
          const { screen, resizable } = host.getState().device
          if (resizable === undefined) {
            throw new Error(`${host.getState().device.id} has a fixed size. Resizable devices: ${host.devices.filter((candidate) => candidate.resizable).map((candidate) => candidate.id).join(', ')}`)
          }
          host.setScreenSize({ width: width ?? screen.width, height: height ?? screen.height }, origin)
        }
        return simState(host)
      }
      plugins.set(command.plugin, command.patch, origin)
      return plugins.get(command.plugin)
    case 'screenshot': {
      const { device } = host.getState()
      const shot = await captureScreen({ pixelRatio: device.pixelRatio, frame: command.frame ?? true })
      const bytes = new Uint8Array(await shot.blob.arrayBuffer())
      let binary = ''
      for (let at = 0; at < bytes.length; at += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
      }
      return { png: btoa(binary), width: shot.width, height: shot.height, pixelRatio: shot.pixelRatio, device: device.id, frame: command.frame ?? true } satisfies ScreenshotResult
    }
    case 'run':
      return await plugins.run(command.plugin, command.action, command.args, origin)
  }
}
