/**
 * Known ways Yoga (with React Native's errata) and CSS lay out differently, which web-sim does not (yet) bridge.
 * A minimal case is put in the first family whose features it has, so a run's summary separates them from what is
 * new. A guess from the case's features, not a proof: read the case before believing it.
 */
import type { Failure } from './check.ts'
import { walk, type Case, type Style } from './tree.ts'

export type Family = { id: string; about: string; matches: (styles: Style[], c: Case, failure: Failure) => boolean }

const has = (styles: Style[], test: (key: string, value: string | number) => boolean) =>
  styles.some((style) => Object.entries(style).some(([key, value]) => test(key, value)))

export const FAMILIES: Family[] = [
  {
    id: 'aspect-ratio',
    about: 'aspectRatio: Yoga applies the ratio to a grown, based or margin-reduced size where CSS stretches or keeps the content size',
    matches: (styles) => has(styles, (key) => key === 'aspectRatio'),
  },
  {
    id: 'absolute-insets',
    about: 'An absolute child with no inset on an axis sits at the parent\'s border edge, ignoring its padding, and percentage insets and sizes resolve against the padding-less size (YGErrataAbsolutePositionWithoutInsetsExcludesPadding, AbsolutePercentAgainstInnerSize)',
    matches: (styles) => has(styles, (key, value) => key === 'position' && value === 'absolute') && has(styles, (key) => key.startsWith('padding')),
  },
  {
    id: 'percent-of-available',
    about: 'A percentage against a parent with no size of its own resolves against the space the parent has (the screen), where CSS treats it as auto or 0',
    matches: (styles) => has(styles, (_, value) => typeof value === 'string' && value.endsWith('%')),
  },
  {
    id: 'reversed-offsets',
    about: 'Relative left/right/top/bottom in a reversed or wrap-reverse container move the other way, or not at all',
    matches: (styles) =>
      has(styles, (key, value) => (key === 'flexDirection' && String(value).endsWith('reverse')) || (key === 'flexWrap' && value === 'wrap-reverse')) &&
      has(styles, (key) => ['left', 'right', 'top', 'bottom'].includes(key)),
  },
  {
    id: 'wrap',
    about: 'flexWrap: a single wrapped line, wrap-reverse and alignContent place items differently',
    matches: (styles) => has(styles, (key) => key === 'flexWrap'),
  },
  {
    id: 'legacy-stretch',
    about: 'Yoga\'s legacy stretch (YGErrataStretchFlexBasis): a growing view in a parent with no height of its own fills the space the parent has, and a flex: 1 view with content can be 0 tall, where CSS sizes both to their content',
    matches: (styles, _, failure) =>
      failure.category === 'box' && has(styles, (key, value) => ((key === 'flexGrow' || key === 'flex') && Number(value) > 0) || key === 'flexBasis'),
  },
  {
    id: 'min-max',
    about: 'min and max sizes against flexBasis and content: Yoga sizes the parent from the unclamped child',
    matches: (styles) => has(styles, (key) => key.startsWith('min') || key.startsWith('max')),
  },
]

export function family(c: Case, failure: Failure): Family | null {
  const styles: Style[] = []
  walk(c.root, (n) => {
    styles.push(n.style, n.inline ?? {}, n.contentStyle ?? {})
    // A list's own base style grows, as a ScrollView's does.
    if (n.kind !== 'view') styles.push({ flexGrow: 1 })
  })
  return FAMILIES.find((f) => f.matches(styles, c, failure)) ?? null
}
