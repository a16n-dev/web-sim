import { createContext, use, useEffect, useId, useState } from 'react'
// The package's own navigation core, for the screen this navigator sits in.
// @ts-expect-error -- a file of the package, not of this folder
import { NavigationContext } from '../../core'
// @ts-expect-error -- the file this one replaces
import { NativeStackView as Original } from 'web-sim:original'
import { requestAutoHidden } from '../../plugins/home-indicator/requests.ts'

type Navigation = {
  isFocused(): boolean
  addListener(event: 'focus' | 'blur', listener: () => void): () => void
}

type Props = {
  state: { index: number; routes: { key: string; name: string }[] }
  descriptors: Record<string, { options: { autoHideHomeIndicator?: boolean } }>
}

/** How many native stacks this one sits in. */
const Depth = createContext(0)

/**
 * The web native stack as it is, which ignores `autoHideHomeIndicator`, plus what iOS does with that option: the
 * focused screen of the deepest focused stack decides whether the home indicator auto-hides.
 */
export function NativeStackView(props: Props) {
  const depth = use(Depth)
  const parent = use(NavigationContext) as Navigation | undefined
  const focused = useParentFocused(parent)
  const id = useId()
  const route = props.state.routes[props.state.index]
  const autoHidden = route === undefined ? undefined : props.descriptors[route.key]?.options.autoHideHomeIndicator
  useEffect(() => {
    requestAutoHidden(id, { depth, focused, autoHidden, source: route?.name ?? '' })
  }, [id, depth, focused, autoHidden, route?.name])
  useEffect(() => () => requestAutoHidden(id, null), [id])
  return (
    <Depth value={depth + 1}>
      <Original {...props} />
    </Depth>
  )
}

/** Whether the screen this stack sits in is focused: the root stack always is. */
function useParentFocused(parent: Navigation | undefined): boolean {
  const [focused, setFocused] = useState(() => parent?.isFocused() ?? true)
  useEffect(() => {
    if (parent === undefined) {
      setFocused(true)
      return
    }
    setFocused(parent.isFocused())
    const offFocus = parent.addListener('focus', () => setFocused(true))
    const offBlur = parent.addListener('blur', () => setFocused(false))
    return () => {
      offFocus()
      offBlur()
    }
  }, [parent])
  return focused
}
