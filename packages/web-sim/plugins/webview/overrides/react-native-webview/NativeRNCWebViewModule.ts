/**
 * `RNCWebViewModule`: the app's answer to `onShouldStartLoadWithRequest`, for the navigation waiting under that lock.
 * The native view (`RNCWebViewNativeComponent.tsx`) keeps the waiting navigations on the app's window.
 */
type Locks = Map<number, (allow: boolean) => void>

export default {
  shouldStartLoadWithLockIdentifier(shouldStart: boolean, lockIdentifier: number) {
    const locks = (window as Window & { __webSimWebViewLocks?: Locks }).__webSimWebViewLocks
    locks?.get(lockIdentifier)?.(shouldStart)
    locks?.delete(lockIdentifier)
  },
  isFileUploadSupported: () => Promise.resolve(true),
}
