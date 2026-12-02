import { plugin, realNow } from 'web-sim/runtime'
import { INITIAL_KEEP_AWAKE, type KeepAwakeState } from '../../state.ts'

const keepAwake = () => plugin<KeepAwakeState>('keep-awake', INITIAL_KEEP_AWAKE)

/**
 * `ExpoKeepAwake` as on a device: each tag holds the screen awake until it is released, and releasing a tag that
 * isn't held does nothing. Native modules have no `addListenerForTag`, so `addListener` throws `UnavailabilityError`.
 */
export default {
  async isAvailableAsync() {
    return true
  },
  async activate(tag: string) {
    const { tags } = keepAwake().get()
    if (!tags.includes(tag)) {
      keepAwake().set({ tags: [...tags, tag], screen: 'on', idleSince: realNow() })
    }
  },
  async deactivate(tag: string) {
    const { tags } = keepAwake().get()
    if (tags.includes(tag)) {
      // The idle timer starts again from the release.
      keepAwake().set({ tags: tags.filter((held) => held !== tag), idleSince: realNow() })
    }
  },
}
