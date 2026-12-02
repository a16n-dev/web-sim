# layout-fuzz

A differential layout fuzzer for web-sim. It makes random React Native view trees, lays each out twice, and compares:

- **Yoga** (`yoga-layout`), set up as React Native's Fabric renderer sets it up: every errata on (`YGErrataAll`, React
  Native's default layout conformance), points rounded to a 3x screen, and the views React Native adds itself (a
  ScrollView's content container, a FlatList's cells). This is the reference.
- **The simulator**: the same tree in web-sim, in headless Chrome, on a simulated iPhone 17 Pro (`app/index.tsx`).

```sh
pnpm fuzz:layout                          # saved cases, then 300 random ones from a random seed
pnpm fuzz:layout --runs 1000 --seed 42    # reproducible
pnpm fuzz:layout --cases-only             # just the saved cases: the regression tests
pnpm fuzz:layout --save                   # also save each new minimal failure to cases/ as open
```

Other flags: `--pages 4` (pages laid out side by side), `--max-findings 30` (minimal cases to shrink per run),
`--port 5390`, `--device iphone-17-pro`, `--headed`.

## What a case is

A case (`src/tree.ts`) is plain JSON: a frame size and a tree of `view`, `scroll` and `flatlist` nodes, each with a
`style`. A node can also have:

- `inline`: style written onto the element after render, as Reanimated's animated styles are on the web;
- `sheet: true`: its style goes through `StyleSheet.create`, so react-native-web gives it atomic classes. Without it
  the style is an object written in place, which react-native-web renders as an inline style. web-sim's CSS has to
  match both;
- `horizontal`, `paging` (`pagingEnabled`), `contentStyle` (`contentContainerStyle`) for lists;
- `ops`: changes made after the first layout (a style set or cleared, a node inserted or removed). The second layout
  checks that onLayout followed.

The generator covers flex direction, wrap, justify and align, grow, shrink, basis and the `flex` shorthand, sizes,
min and max sizes and percentages, margins (with `auto`), padding, gap, borders, `aspectRatio`, `overflow`,
`display: 'none'`, relative offsets, absolute children with insets, and ScrollViews and FlatLists, horizontal and
paged. No text: fonts would make every case differ.

## What is checked (`src/check.ts`)

- `box`: a node's border box, from the frame's top left, is more than a pixel off Yoga's.
- `event-stale`: a node is where Yoga puts it, but its last onLayout isn't where it is (it missed a change).
- `event-frame`: onLayout reported where the view is, but measured from another parent than React Native's (an
  element react-native-web adds).

Each kind of failure in a case is shrunk (`src/shrink.ts`) to a minimal case that still fails the same way: changes,
nodes, flags and style properties are dropped one at a time. Distinct minimal cases are printed, and written to
`.out/findings.json`.

## Saved cases

`cases/*.json` are regression tests. A `fixed` case must pass, or the run fails. An `open` case is a known difference,
reported but not failed on, and its failures aren't reported again as new findings.
