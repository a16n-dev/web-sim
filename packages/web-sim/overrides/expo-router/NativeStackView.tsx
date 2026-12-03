import { createContext, use, useEffect, useId, useState, type ReactNode } from 'react'
// The package's own navigation core, for the screen this navigator sits in.
// @ts-expect-error -- a file of the package, not of this folder
import { NavigationContext } from '../../core'
// @ts-expect-error -- a file of the package, not of this folder
import { getHeaderTitle, Header, Screen } from '../../elements'
// @ts-expect-error -- the file this one replaces
import { NativeStackView as Original } from 'web-sim:original'
import { View } from 'react-native'
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context'
import { requestAutoHidden } from '../../plugins/home-indicator/requests.ts'
import { Sheet, sheetKind, type SafeArea, type SheetOptions } from './Sheet.tsx'
import { requestStatusBarStyle, type ScreenStatusBarStyle } from './statusBarRequests.ts'

type Navigation = {
  isFocused(): boolean
  addListener(event: 'focus' | 'blur', listener: () => void): () => void
}

type Route = { key: string; name: string; params?: object }

type Options = SheetOptions & {
  autoHideHomeIndicator?: boolean
  statusBarStyle?: ScreenStatusBarStyle
  headerShown?: boolean
  headerTransparent?: boolean
  header?: (props: { back: undefined; options: Options; route: Route; navigation: unknown }) => ReactNode
}

type Descriptor = { options: Options; route: Route; navigation: { goBack(): void }; render(): ReactNode }

type Props = {
  state: { index: number; routes: Route[] }
  descriptors: Record<string, Descriptor>
}

/** How many native stacks this one sits in. */
const Depth = createContext(0)

/**
 * The web native stack as it is, which ignores `autoHideHomeIndicator` and `statusBarStyle`, plus what iOS does with
 * them: the focused screen of the deepest focused stack decides whether the home indicator auto-hides, and the deepest
 * focused screen that sets a status bar style sets it.
 */
export function NativeStackView(props: Props) {
  const depth = use(Depth)
  const parent = use(NavigationContext) as Navigation | undefined
  const focused = useParentFocused(parent)
  const id = useId()
  const route = props.state.routes[props.state.index]
  const descriptors = withSheets(props)
  const options = route === undefined ? undefined : descriptors[route.key]?.options
  const autoHidden = options?.autoHideHomeIndicator
  const statusBarStyle = options?.statusBarStyle
  useEffect(() => {
    requestAutoHidden(id, { depth, focused, autoHidden, source: route?.name ?? '' })
  }, [id, depth, focused, autoHidden, route?.name])
  useEffect(() => {
    requestStatusBarStyle(id, { depth, focused, style: statusBarStyle })
  }, [id, depth, focused, statusBarStyle])
  useEffect(
    () => () => {
      requestAutoHidden(id, null)
      requestStatusBarStyle(id, null)
    },
    [id],
  )
  return (
    <Depth value={depth + 1}>
      <Original {...props} descriptors={descriptors} />
    </Depth>
  )
}

const SAFE_AREA: SafeArea = { useInsets: useSafeAreaInsets, Context: SafeAreaInsetsContext as SafeArea['Context'] }

/**
 * Screens presented as sheets (`sheetKind`) drawn as sheets. The web stack draws every presentation as a push, except
 * transparent modals, which keep the screen under them on show. So a sheet's screen goes to it as a transparent modal
 * without a header, and draws the sheet itself, with its header inside, as a modal's is (no status bar above it, iOS's
 * taller modal navigation bar, no back button since it starts a presentation of its own).
 */
function withSheets({ state, descriptors }: Props): Props['descriptors'] {
  let changed: Props['descriptors'] | null = null
  state.routes.forEach((route, index) => {
    const descriptor = descriptors[route.key]
    const kind = descriptor === undefined ? null : sheetKind(descriptor.options.presentation)
    if (descriptor === undefined || kind === null || index === 0) {
      return
    }
    const { options, navigation } = descriptor
    changed ??= { ...descriptors }
    changed[route.key] = {
      ...descriptor,
      options: {
        ...options,
        presentation: 'transparentModal',
        headerShown: false,
        contentStyle: { backgroundColor: 'transparent' },
        // Over the dimmed screen under a page sheet, iOS draws the status bar light.
        statusBarStyle: options.statusBarStyle ?? (kind === 'page' ? 'light' : undefined),
      },
      render: () => (
        <Sheet kind={kind} options={options} safeArea={SAFE_AREA} onDismiss={() => navigation.goBack()}>
          <Screen
            focused={state.index === index}
            modal
            route={route}
            navigation={navigation}
            headerShown={options.headerShown}
            headerTransparent={options.headerTransparent}
            headerStatusBarHeight={0}
            header={
              options.header !== undefined ? (
                options.header({ back: undefined, options, route, navigation })
              ) : (
                <Header {...options} title={getHeaderTitle(options, route.name)} headerStatusBarHeight={0} />
              )
            }
            style={{ flex: 1 }}>
            <View style={[{ flex: 1 }, options.contentStyle as object]}>{descriptor.render()}</View>
          </Screen>
        </Sheet>
      ),
    }
  })
  return changed ?? descriptors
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
