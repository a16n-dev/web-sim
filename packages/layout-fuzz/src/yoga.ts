/**
 * The reference: a case laid out by Yoga as React Native lays it out (Fabric's `YogaLayoutableShadowNode`): every
 * errata on (`YGErrataAll`, React Native's default conformance), points rounded to the screen's pixels, and the
 * views React Native adds around a list's children: a ScrollView is its own node with a content container inside,
 * and a FlatList wraps each item in a cell.
 */
import Yoga, {
  Align,
  Direction,
  Display,
  Edge,
  Errata,
  FlexDirection,
  Gutter,
  Justify,
  Overflow,
  PositionType,
  Wrap,
  type Node as YogaNode,
} from 'yoga-layout'
import type { Case, Node, Style, Value } from './tree.ts'

export type Frame = { x: number; y: number; width: number; height: number }
export type Layout = {
  /** Each node's border box, from the case's frame's top left. */
  boxes: Map<number, Frame>
  /** Each node's frame in its parent node, as onLayout reports it. */
  frames: Map<number, Frame>
  /** Nodes that are not drawn (`display: 'none'`, or inside one). */
  hidden: Set<number>
}

const config = Yoga.Config.create()
config.setErrata(Errata.All)
config.setPointScaleFactor(3)

const FLEX_DIRECTION: Record<string, FlexDirection> = {
  row: FlexDirection.Row,
  column: FlexDirection.Column,
  'row-reverse': FlexDirection.RowReverse,
  'column-reverse': FlexDirection.ColumnReverse,
}
const JUSTIFY: Record<string, Justify> = {
  'flex-start': Justify.FlexStart,
  center: Justify.Center,
  'flex-end': Justify.FlexEnd,
  'space-between': Justify.SpaceBetween,
  'space-around': Justify.SpaceAround,
  'space-evenly': Justify.SpaceEvenly,
}
const ALIGN: Record<string, Align> = {
  auto: Align.Auto,
  'flex-start': Align.FlexStart,
  center: Align.Center,
  'flex-end': Align.FlexEnd,
  stretch: Align.Stretch,
  baseline: Align.Baseline,
  'space-between': Align.SpaceBetween,
  'space-around': Align.SpaceAround,
}
const EDGES: Record<string, Edge[]> = {
  '': [Edge.All],
  Horizontal: [Edge.Horizontal],
  Vertical: [Edge.Vertical],
  Top: [Edge.Top],
  Left: [Edge.Left],
  Right: [Edge.Right],
  Bottom: [Edge.Bottom],
}

type Length = number | 'auto' | `${number}%` | undefined
const len = (value: Value): Length => value as Length

function applyStyle(node: YogaNode, style: Style) {
  for (const [key, value] of Object.entries(style)) {
    const edges = /^(margin|padding|borderWidth)(.*)$/.exec(key)
    if (edges !== null && key !== 'borderWidth') {
      for (const edge of EDGES[edges[2]] ?? []) {
        if (edges[1] === 'margin') node.setMargin(edge, len(value))
        else node.setPadding(edge, len(value) as number)
      }
      continue
    }
    switch (key) {
      case 'width': node.setWidth(len(value)); break
      case 'height': node.setHeight(len(value)); break
      case 'minWidth': node.setMinWidth(len(value) as number); break
      case 'maxWidth': node.setMaxWidth(len(value) as number); break
      case 'minHeight': node.setMinHeight(len(value) as number); break
      case 'maxHeight': node.setMaxHeight(len(value) as number); break
      case 'flex': node.setFlex(value as number); break
      case 'flexGrow': node.setFlexGrow(value as number); break
      case 'flexShrink': node.setFlexShrink(value as number); break
      case 'flexBasis': node.setFlexBasis(len(value)); break
      case 'flexDirection': node.setFlexDirection(FLEX_DIRECTION[value as string]); break
      case 'justifyContent': node.setJustifyContent(JUSTIFY[value as string]); break
      case 'alignItems': node.setAlignItems(ALIGN[value as string]); break
      case 'alignSelf': node.setAlignSelf(ALIGN[value as string]); break
      case 'alignContent': node.setAlignContent(ALIGN[value as string]); break
      case 'flexWrap': node.setFlexWrap(value === 'wrap' ? Wrap.Wrap : value === 'wrap-reverse' ? Wrap.WrapReverse : Wrap.NoWrap); break
      case 'gap': node.setGap(Gutter.All, len(value) as number); break
      case 'rowGap': node.setGap(Gutter.Row, len(value) as number); break
      case 'columnGap': node.setGap(Gutter.Column, len(value) as number); break
      case 'aspectRatio': node.setAspectRatio(value as number); break
      case 'borderWidth': node.setBorder(Edge.All, value as number); break
      case 'overflow': node.setOverflow(value === 'hidden' ? Overflow.Hidden : value === 'scroll' ? Overflow.Scroll : Overflow.Visible); break
      case 'display': node.setDisplay(value === 'none' ? Display.None : Display.Flex); break
      case 'position': node.setPositionType(value === 'absolute' ? PositionType.Absolute : PositionType.Relative); break
      case 'top': node.setPosition(Edge.Top, len(value) as number); break
      case 'left': node.setPosition(Edge.Left, len(value) as number); break
      case 'right': node.setPosition(Edge.Right, len(value) as number); break
      case 'bottom': node.setPosition(Edge.Bottom, len(value) as number); break
      default: throw new Error(`yoga: unknown style ${key}`)
    }
  }
}

/** What a node's own style comes to: the style prop, then what an animated style wrote over it. */
export function ownStyle(node: Node): Style {
  return { ...node.style, ...(node.inline ?? {}) }
}

export function layout(c: Case): Layout {
  const created: YogaNode[] = []
  const make = (style: Style) => {
    const node = Yoga.Node.create(config)
    created.push(node)
    applyStyle(node, style)
    return node
  }
  // Which Yoga node is each case node, and which is its parent as onLayout counts it.
  const nodes = new Map<number, YogaNode>()
  const hiddenIds = new Set<number>()

  function build(node: Node, hidden: boolean): YogaNode {
    const style = ownStyle(node)
    const isHidden = hidden || style.display === 'none'
    if (isHidden) hiddenIds.add(node.id)
    if (node.kind === 'view') {
      const yoga = make(style)
      node.children.forEach((child, i) => yoga.insertChild(build(child, isHidden), i))
      nodes.set(node.id, yoga)
      return yoga
    }
    const direction = node.horizontal ? 'row' : 'column'
    const outer = make({ flexGrow: 1, flexShrink: 1, flexDirection: direction, overflow: 'scroll', ...style })
    const content = make({ ...(node.horizontal ? { flexDirection: 'row' } : {}), ...(node.contentStyle ?? {}) })
    outer.insertChild(content, 0)
    node.children.forEach((child, i) => {
      if (node.kind === 'flatlist') {
        const cell = make(node.horizontal ? { flexDirection: 'row' } : {})
        cell.insertChild(build(child, isHidden), 0)
        content.insertChild(cell, i)
      } else {
        content.insertChild(build(child, isHidden), i)
      }
    })
    nodes.set(node.id, outer)
    return outer
  }

  const frame = make({ width: c.width, height: c.height })
  frame.insertChild(build(c.root, false), 0)
  frame.calculateLayout(c.width, c.height, Direction.LTR)

  const boxes = new Map<number, Frame>()
  const frames = new Map<number, Frame>()
  const absolute = (node: YogaNode): { x: number; y: number } => {
    let x = 0
    let y = 0
    for (let n: YogaNode | null = node; n !== null && n !== frame; n = n.getParent()) {
      const l = n.getComputedLayout()
      x += l.left
      y += l.top
    }
    return { x, y }
  }
  for (const [id, yoga] of nodes) {
    const l = yoga.getComputedLayout()
    frames.set(id, { x: l.left, y: l.top, width: l.width, height: l.height })
    boxes.set(id, { ...absolute(yoga), width: l.width, height: l.height })
  }
  frame.freeRecursive()
  return { boxes, frames, hidden: hiddenIds }
}
