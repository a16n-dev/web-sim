# Layout fuzzing: findings

`pnpm fuzz:layout` (packages/layout-fuzz) lays out random view trees with Yoga, set up as React Native's Fabric sets
it up, and in the simulator, and shrinks every difference to a minimal case. This is what the first runs found
(about 1,000 cases, seeds 1, 1000, 5000 and 9000).

## Checks

Each of the four layout bugs fixed recently is a saved case, and each fails when its fix is reverted:

| Case | Fix |
| --- | --- |
| `growing-column-capped` | A growing view with no height is capped to its column (1b82ff5) |
| `absolute-inline-in-row` | An absolute child with an inline position (Reanimated) spans its row (fad7f10) |
| `paging-page-height` | A paged horizontal list's pages stretch to its height (fad7f10) |
| `onlayout-on-move` | onLayout fires when a view moves without resizing (51f4a2d) |

## Fixed here

| Case | What was wrong |
| --- | --- |
| `paging-page-onlayout` | A page of a paged ScrollView reported onLayout from react-native-web's snap wrapper, so every page was at x = 0. The wrapper is now marked, and onLayout measures from the list's content, as React Native's does. |
| `growing-column-inline` | The growing-view cap (and the row `fit-content` rule) only matched `StyleSheet.create` styles, which react-native-web turns into classes. A style object written in place, `style={{ flexGrow: 1 }}`, is an inline style, so a page container written that way still grew to its list and the list didn't scroll. Both are matched now. |
| `flex-zero` | `flex: 0` is inflexible in Yoga (`0 0 auto`), sized by its content. react-native-web passes it to CSS, where it is `0 1 0%`, so a view with `flex: 0` and no height was 0 tall. |
| `aspect-ratio-stretch` | `{ height: 100, aspectRatio: 2 }` in a column is 200 wide in Yoga. In CSS the stretched width wins over the ratio, so it spanned the column. A view with an aspect ratio and only one of width and height now takes the other from the ratio. |
| (no case) | An app without expo-router (a plain `AppRegistry` or default-exported entry) didn't load: the app's entry imported `expo-router` even when it wasn't used. Found by running the fuzz app, which is such an app. |

## Open

These are differences between Yoga with React Native's errata and CSS. Each has an `open-*` case. Most random trees
hit one of them (about 4 in 10), so the fuzzer groups each finding under one of these families (`src/families.ts`) and
marks the rest `[new]`.

Likely to show in real apps:

- **Legacy stretch** (`open-legacy-stretch`). React Native keeps Yoga's `YGErrataStretchFlexBasis`: a growing view
  whose parent has no height fills the space the parent has (often the screen), and a `flex: 1` view with content
  inside a parent with no height can be 0 tall. CSS sizes both to their content. The cap from 1b82ff5 handles the
  case where the growing view would be too tall; the case where it would be too short isn't handled.
- **Percentages of available space** (`open-percent-of-available`). `height: '100%'` (or a `%` width, basis, margin
  or minimum) in a parent with no size of its own resolves against the space the parent has. CSS treats it as auto.
  An app that relies on it (a full-height view inside an unsized wrapper) shows the view 0 tall.
- **Absolute children and padding** (`open-absolute-ignores-padding`, `open-absolute-percent-inner`). An absolute
  child with no inset on an axis sits at the parent's border edge, not inside its padding, and percentage insets and
  sizes resolve against the size less the padding. An overlay without `top` inside a padded card would sit lower in
  the simulator.

Unlikely in real apps:

- **aspectRatio** with a margin, a flex basis, growing, or a percentage size (`open-aspect-ratio-margin`).
- **Relative offsets in reversed containers** (`open-reversed-offset`): `right` in a `row-reverse` moves the other way.
- **Wrapping** with one line, `wrap-reverse` and `alignContent` (`open-wrap-single-line`).
- **min/max sizes** against a flex basis (`open-min-height-basis`).
- **Unexplained**: `open-row-child-stretch`, a row child with `alignSelf: 'flex-start'` holding an empty view is the
  row's full width in Yoga. Probably the legacy stretch again, on the cross axis.

The first three are worth fixing next, probably by computing these sizes rather than with CSS rules: each depends on
whether the parent's size is its own or given to it, which CSS selectors can't see.

onLayout held up: with random changes after the first layout (sizes, margins, insets, nodes added and removed) no run
found an onLayout that missed a change.
