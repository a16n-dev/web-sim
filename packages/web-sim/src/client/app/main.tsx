// First, so the event log has the app's console from its first line.
import { reportCrash } from './console.ts'
import './appFocus.ts'
import './appDocument.ts'
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { AppRegistry } from 'react-native'
import { getHost, getState } from '../../runtime/index.ts'
import { routeContext } from './routeContext.ts'
import { enableClearButtons } from './clearButton.ts'
import { enableDragScroll, showFingerCursor } from './touch.ts'

/**
 * A static build's app frame loads at the base, with the path the app was on in `web-sim-path` (see `frameUrl` in the
 * shell). It becomes the frame's URL before expo-router reads it.
 */
const pathFromShell = new URLSearchParams(location.search).get('web-sim-path')
if (pathFromShell !== null) {
  history.replaceState(history.state, '', import.meta.env.BASE_URL + pathFromShell.slice(1))
}

enableDragScroll(document)
showFingerCursor(document)
enableClearButtons()

const rootElement = document.getElementById('root')!

/** Once the app has drawn its first frame, the splash screen hides, unless the app holds it. */
function reportFirstRender() {
  requestAnimationFrame(() => requestAnimationFrame(() => getHost().appRendered()))
}

async function start() {
  // Loaded here, not imported above: it imports every route, so a route (or anything it imports) that throws as it
  // loads lands in `start`'s catch and shows on the screen, rather than leaving it blank.
  const { loadEntry, loadRouter, mode, routes, routesDir } = await import('virtual:web-sim/app-config')
  if (mode === 'router' && routes !== null && routesDir !== null && loadRouter !== null) {
    const { ExpoRoot } = await loadRouter()
    const context = routeContext(routes, routesDir, getState().device.platform)
    createRoot(rootElement).render(
      <CrashReport>
        <ExpoRoot context={context as never} />
      </CrashReport>,
    )
    reportFirstRender()
    return
  }
  const module = await loadEntry!()
  // An entry that default-exports its root component, rather than registering it.
  if (typeof module.default === 'function' && AppRegistry.getAppKeys().length === 0) {
    AppRegistry.registerComponent('main', () => module.default as never)
  }
  // `registerRootComponent` runs the app itself on the web; `AppRegistry.registerComponent` alone does not.
  const [key] = AppRegistry.getAppKeys()
  if (key !== undefined && rootElement.childElementCount === 0) {
    AppRegistry.runApplication(key, { rootTag: rootElement, initialProps: {} } as never)
  }
  reportFirstRender()
}

type CrashReportState = { error: Error | null; componentStack: string }

class CrashReport extends Component<{ children: ReactNode }, CrashReportState> {
  state: CrashReportState = { error: null, componentStack: '' }

  static getDerivedStateFromError(error: Error): Partial<CrashReportState> {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportCrash(error, info.componentStack ?? undefined)
    this.setState({ componentStack: info.componentStack ?? '' })
  }

  render() {
    const { error, componentStack } = this.state
    if (error === null) {
      return this.props.children
    }
    return <CrashScreen text={`${error.message}\n\n${error.stack ?? ''}\n\nComponent stack:${componentStack}`} />
  }
}

function CrashScreen({ text }: { text: string }) {
  return (
    <pre
      id="web-sim-crash"
      style={{
        margin: 0,
        padding: '72px 16px 16px',
        height: '100%',
        overflow: 'auto',
        boxSizing: 'border-box',
        fontSize: 11,
        whiteSpace: 'pre-wrap',
        background: '#b3261e',
        color: 'white',
      }}
    >
      {text}
    </pre>
  )
}

start().catch((error: unknown) => {
  reportCrash(error)
  const message = `The app failed to load.\n\n${error instanceof Error ? `${error.message}\n\n${error.stack ?? ''}` : String(error)}`
  createRoot(rootElement).render(<CrashScreen text={message} />)
  throw error
})
