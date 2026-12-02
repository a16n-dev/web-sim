/**
 * The shell and the app load the same page. Framed, it is the app; on its own, the shell that frames it. `?app`
 * opens the app alone, on the default device.
 */
const isApp = window.self !== window.top || new URLSearchParams(window.location.search).has('app')

if (isApp) {
  // What fails before the app's own crash screen exists (a plugin's app module, say) still shows, not a blank screen.
  import('./app/main.tsx').catch((error: unknown) => {
    const screen = document.createElement('pre')
    screen.id = 'web-sim-crash'
    screen.style.cssText =
      'position:fixed;inset:0;margin:0;padding:72px 16px 16px;overflow:auto;font-size:11px;white-space:pre-wrap;background:#b3261e;color:white'
    screen.textContent = `The app failed to load.\n\n${error instanceof Error ? `${error.message}\n\n${error.stack ?? ''}` : String(error)}`
    document.body.append(screen)
    throw error
  })
} else {
  void import('./shell/main.tsx')
}
