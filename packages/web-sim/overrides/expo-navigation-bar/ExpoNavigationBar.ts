import { NativeModule, registerWebModule } from 'expo'
import { getHost } from 'web-sim/runtime'

/**
 * Android's navigation bar module: the style (the colour of the handle or buttons) and visibility go to the drawn
 * navigation bar. Since SDK 54 apps draw edge to edge, so there is no background colour to set.
 */
type Visibility = 'visible' | 'hidden'

class ExpoNavigationBar extends NativeModule<{ 'ExpoNavigationBar.didChange': (event: { visibility: Visibility; rawVisibility: number }) => void }> {
  async setStyle(style: 'light' | 'dark') {
    getHost().setNavigationBar({ style })
  }

  async setHidden(hidden: boolean) {
    const before = getHost().getNavigationBar().hidden
    getHost().setNavigationBar({ hidden })
    if (before !== hidden) {
      // View.SYSTEM_UI_FLAG_HIDE_NAVIGATION is 2.
      this.emit('ExpoNavigationBar.didChange', { visibility: hidden ? 'hidden' : 'visible', rawVisibility: hidden ? 2 : 0 })
    }
  }

  async getVisibilityAsync(): Promise<Visibility> {
    return getHost().getNavigationBar().hidden ? 'hidden' : 'visible'
  }
}

export default registerWebModule(ExpoNavigationBar, 'ExpoNavigationBar')
