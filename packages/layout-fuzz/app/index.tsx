/**
 * The app the fuzzer runs in the simulator. It draws whatever case the driver gives it (`window.__fuzz.run`), lets
 * it lay out, measures every node's box and the last frame its onLayout reported, then applies the case's changes and
 * measures again.
 */
import { useLayoutEffect, useRef, useState } from 'react'
import { FlatList, ScrollView, StyleSheet, View } from 'react-native'

type Value = number | string
type Style = Record<string, Value>
type Node = {
  id: number
  kind: 'view' | 'scroll' | 'flatlist'
  style: Style
  inline?: Style
  sheet?: boolean
  horizontal?: boolean
  paging?: boolean
  contentStyle?: Style
  children: Node[]
}
type Frame = { x: number; y: number; width: number; height: number }
type Measured = { boxes: Record<number, Frame>; events: Record<number, Frame>; parents: Record<number, Frame> }

const events = new Map<number, Frame>()
const sheets = new Map<string, object>()

function sheet(style: Style | undefined): object | undefined {
  if (style === undefined) return undefined
  const key = JSON.stringify(style)
  let created = sheets.get(key)
  if (created === undefined) {
    created = StyleSheet.create({ s: style as never }).s
    sheets.set(key, created)
  }
  return created
}

/** Reanimated's web path: each property set on the element's style, numbers in px. */
function writeInline(element: HTMLElement | null, inline: Style | undefined, previous: { current: Style }) {
  if (element === null) return
  for (const key of Object.keys(previous.current)) {
    if (inline?.[key] === undefined) element.style.removeProperty(key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`))
  }
  for (const [key, value] of Object.entries(inline ?? {})) {
    ;(element.style as unknown as Record<string, string>)[key] = typeof value === 'number' ? `${value}px` : value
  }
  previous.current = { ...(inline ?? {}) }
}

function FuzzNode({ node }: { node: Node }) {
  const ref = useRef<HTMLElement | null>(null)
  const previous = useRef<Style>({})
  useLayoutEffect(() => writeInline(ref.current, node.inline, previous))
  const style = node.sheet ? sheet(node.style) : node.style
  const onLayout = (event: { nativeEvent: { layout: Frame } }) => {
    const { x, y, width, height } = event.nativeEvent.layout
    events.set(node.id, { x, y, width, height })
  }
  const testID = `f${node.id}`
  const children = node.children.map((child) => <FuzzNode key={child.id} node={child} />)
  if (node.kind === 'scroll') {
    return (
      <ScrollView
        testID={testID}
        style={style as never}
        contentContainerStyle={(node.sheet ? sheet(node.contentStyle) : node.contentStyle) as never}
        horizontal={node.horizontal}
        pagingEnabled={node.paging}
        onLayout={onLayout}
      >
        {children}
      </ScrollView>
    )
  }
  if (node.kind === 'flatlist') {
    return (
      <FlatList
        testID={testID}
        style={style as never}
        contentContainerStyle={(node.sheet ? sheet(node.contentStyle) : node.contentStyle) as never}
        horizontal={node.horizontal}
        pagingEnabled={node.paging}
        onLayout={onLayout}
        data={node.children}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => <FuzzNode node={item} />}
      />
    )
  }
  return (
    <View ref={ref as never} testID={testID} style={style as never} onLayout={onLayout}>
      {children}
    </View>
  )
}

const frames = (count: number) =>
  new Promise<void>((resolve) => {
    const step = (left: number) => (left === 0 ? resolve() : requestAnimationFrame(() => step(left - 1)))
    step(count)
  })

function measure(): Measured {
  const frameElement = document.querySelector('[data-testid="frame"]')!
  const origin = frameElement.getBoundingClientRect()
  const boxes: Measured['boxes'] = {}
  const parents: Measured['parents'] = {}
  for (const element of frameElement.querySelectorAll<HTMLElement>('[data-testid^="f"]')) {
    const id = Number(element.dataset.testid!.slice(1))
    const rect = element.getBoundingClientRect()
    boxes[id] = { x: rect.left - origin.left, y: rect.top - origin.top, width: rect.width, height: rect.height }
    // React Native has no page wrapper in a paged list: onLayout measures from the list's content.
    const wrapper = element.parentElement!
    const parent = (wrapper.dataset.webSimPage !== undefined ? wrapper.parentElement! : wrapper).getBoundingClientRect()
    parents[id] = { x: rect.left - parent.left, y: rect.top - parent.top, width: rect.width, height: rect.height }
  }
  return { boxes, events: Object.fromEntries(events), parents }
}

let show: (value: { key: number; width: number; height: number; root: Node } | null) => void = () => {}
let mounts = 0

declare global {
  interface Window {
    __fuzz: { run: (c: { width: number; height: number; root: Node; after?: Node }) => Promise<{ a: Measured; b?: Measured }> }
  }
}

window.__fuzz = {
  async run(c) {
    events.clear()
    const key = ++mounts
    show({ key, width: c.width, height: c.height, root: c.root })
    // onLayout is checked on the next frame after a change (useElementLayout), and ResizeObserver after layout.
    await frames(4)
    const a = measure()
    if (c.after === undefined) return { a }
    show({ key, width: c.width, height: c.height, root: c.after })
    await frames(4)
    return { a, b: measure() }
  },
}

export default function App() {
  const [current, setCurrent] = useState<{ key: number; width: number; height: number; root: Node } | null>(null)
  show = setCurrent
  if (current === null) return <View testID="ready" />
  return (
    <View key={current.key} testID="frame" style={{ width: current.width, height: current.height }}>
      <FuzzNode node={current.root} />
    </View>
  )
}
