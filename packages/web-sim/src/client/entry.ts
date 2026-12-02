/**
 * The shell and the app load the same page. Framed, it is the app; on its own, the shell that frames it. `?app`
 * opens the app alone, on the default device.
 */
const isApp = window.self !== window.top || new URLSearchParams(window.location.search).has('app')

if (isApp) {
  void import('./app/main.tsx')
} else {
  void import('./shell/main.tsx')
}
