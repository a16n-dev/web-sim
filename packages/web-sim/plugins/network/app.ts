import { plugin } from 'web-sim/runtime'
import { INITIAL_NETWORK, type NetworkState, online } from './state.ts'

/**
 * The app's requests obey the network panel: offline, they fail as React Native's do (`TypeError: Network request
 * failed`); with latency, they wait first. The dev server's own requests are left alone.
 */
const network = plugin<NetworkState>('network', INITIAL_NETWORK)

function isDevServer(url: string): boolean {
  const target = new URL(url, location.href)
  return target.origin === location.origin && /^\/(@|__|node_modules\/)/.test(target.pathname)
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const originalFetch = window.fetch.bind(window)
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (isDevServer(url)) {
    return originalFetch(input, init)
  }
  const { latency } = network.get()
  if (latency > 0) {
    await wait(latency)
  }
  if (!online(network.get())) {
    throw new TypeError('Network request failed')
  }
  return originalFetch(input, init)
}

const send = XMLHttpRequest.prototype.send
const open = XMLHttpRequest.prototype.open
const urls = new WeakMap<XMLHttpRequest, string>()

XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: Parameters<XMLHttpRequest['open']>) {
  urls.set(this, String(args[1]))
  return open.apply(this, args)
} as XMLHttpRequest['open']

XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
  const url = urls.get(this) ?? ''
  if (isDevServer(url)) {
    return send.call(this, body)
  }
  const go = () => {
    if (online(network.get())) {
      send.call(this, body)
    } else {
      // What a failed connection looks like to XHR: status 0, then `error`.
      this.dispatchEvent(new ProgressEvent('error'))
      this.dispatchEvent(new ProgressEvent('loadend'))
    }
  }
  const { latency } = network.get()
  if (latency > 0) {
    setTimeout(go, latency)
  } else {
    go()
  }
}
