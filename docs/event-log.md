# Unified event log: design proposal

Status: approved; phase 1 in progress on the `event-log` branch. Moved from the Claude Doc on 2026-12-02; this file is now the source of truth.

## Summary

Every observable thing in the simulator (network requests, notifications, dialogs, orientation changes, plugin state changes, CLI commands, app console output) becomes one typed **event** in one log. The shell produces events, keeps a recent window for the UI, and streams them to the dev server, which owns the durable store and answers queries. The UI drawer, `web-sim logs` and an HTTP endpoint all share one filter shape.

The main bet: most coverage comes almost free, because nearly everything already funnels through two chokepoints, `HostStore` (device, orientation, appearance, dialogs, banners, haptics, permissions, splash) and `PluginStore.set` / `run` (every plugin's state and actions). Instrumenting those two classes logs most of the simulator on day one; plugins then add a few semantic events where a raw state diff is not readable enough.

## What the code does today

- **State lives in the shell tab.** `HostStore` (`src/client/shell/host.ts`) and `PluginStore` (`src/client/shell/plugins.ts`) hold everything; the app iframe reaches them through `window.parent.__webSimHost` (`src/runtime/index.ts`).
- **The CLI is a relay.** `web-sim state|set|run|plugins` POSTs to `/__web-sim/control`; the dev server forwards over Vite's websocket to the tab and waits up to 5s for its reply (`src/node/control.ts`, `src/client/shell/control.ts`). With no tab open, the CLI gets nothing.
- **Logging is per plugin and ad hoc.** biometrics, contacts, calendar and photos keep a `log: LogEntry[]` (`{time, text}`, newest 10–20) inside their plugin state via `appendLog`, shown with the `<Log>` panel component. That log is persisted to localStorage with the state and rewritten on every `set`. Everything else (network, notifications, orientation, dialogs) is not logged at all.
- **Interception points already exist.** The network plugin's `app.ts` wraps `fetch` and XHR; the notifications override funnels through `NotificationCenter`; `startRun()` marks each app launch or reload.
- **The dev server restarts itself** whenever web-sim's Node code changes (`superviseServer` in `bin/web-sim.ts`), so anything held only in server memory is lost often while you work on web-sim.

## Architecture

Three pieces, one direction of flow:

1. **Producers** (shell and app iframe) call `log(event)`. Everything goes to the shell's `EventLog`, because the app iframe already reaches the shell synchronously through the host.
2. **Shell `EventLog`**: stamps `time`, `run`, `tab` and a local sequence number; keeps a ring buffer (about 5,000 events) for the UI; batches new events to the server every 100ms over the existing Vite websocket (`hot.send('web-sim:events', batch)`), the same channel control replies use.
3. **Server `EventStore`** (new Vite plugin beside `controlChannel`): assigns the global `id`, keeps a 50,000-event ring in memory, appends to a JSONL file, and serves queries over HTTP. The CLI talks only to this.

Why the server owns the store rather than the tab: the CLI works with the tab closed or mid-reload, history survives a shell reload, `--follow` can stream instead of polling through the 5s control relay, and two open tabs land in one log (tagged by `tab`). The cost is one more websocket message type and a small module. The alternative (log only in the tab, CLI queries through the control channel) is simpler but loses events on every reload, which is exactly when you want them.

On shell load, the UI backfills from the server (`GET /__web-sim/events?limit=5000`) so the drawer shows history across reloads.

## Event schema

```ts
type SimEvent = {
  id: number            // global, monotonic; assigned by the server
  time: number          // ms since epoch (computer clock, not the phone's time zone)
  run: number           // which app launch / reload (bumped in startRun)
  tab: string           // which shell tab
  source: string        // 'sim' | 'cli' | 'console' | a plugin id ('network', 'notifications'...)
  kind: string          // dotted, source-first: 'network.response', 'sim.orientation'
  level: 'debug' | 'info' | 'warn' | 'error'
  actor: 'app' | 'user' | 'cli' | 'system'   // who caused it
  summary: string       // one readable line: 'GET /api/todos → 200 (184 ms)'
  data?: Json           // structured payload, capped at 8 KB (truncated: true when cut)
  span?: string         // ties related events: a request id, notification id, dialog id
  repeat?: number       // coalesced repeats of the same kind+summary (replaces appendLog's dedupe)
}
```

- **actor** is the field that makes the log useful for debugging: it separates "the app changed this" from "I changed it in the panel" or "a script changed it". It is known at the call site: `control.ts` passes `cli`, panel `set`/`run` pass `user`, `plugin(id).set` from `web-sim/runtime` passes `app`, timers and route players pass `system`.
- **span** lets the UI fold a request/response pair or a notification's scheduled → delivered → tapped lifecycle into one expandable row, and lets the CLI ask for one thing's whole story.
- **kind** is a free string with a naming convention, not an enum, so user plugins can add kinds without touching web-sim. Plugins may declare their kinds (with a short description) so `web-sim logs --kinds` and the UI can list them before any have fired.

## Producers

**Tier 1: automatic, from the chokepoints (no plugin changes).**

| Where | Events |
|---|---|
| `HostStore.update`, `setScreenSize` | `sim.device`, `sim.orientation`, `sim.appearance`, `sim.resize` |
| `HostStore.startRun` | `sim.launch` (with device, platform; starts a new `run`) |
| `showDialog` / `respondToDialog` | `ui.dialog.shown`, `ui.dialog.answered` (span = dialog id; covers alerts, permission prompts, share, compose, pickers, biometrics) |
| `notify` / `dismissNotification` | `ui.banner.shown`, `ui.banner.tapped` / `dismissed` |
| `haptic` | `haptics.impact`, `haptics.notification`, `haptics.selection`, `haptics.android` (info level, with the style or type) |
| `setStatusBar`, `setNavigationBar`, splash, orientation lock | `ui.statusBar`, `ui.splash.hidden`, `sim.orientationLock` (debug level for the noisy ones) |
| `setPermission` | `permission.changed` (with kind, status, actor) |
| `PluginStore.set` | `<plugin>.state` with the patch as `data` (debug level by default) |
| `PluginStore.run` | `<plugin>.action` with name and args |
| control channel | `cli.command` for every CLI/test command and its result |

**Tier 2: semantic events from plugins.** A one-line API on both sides:

```ts
// app side (overrides, app.ts modules)
import { log } from 'web-sim/runtime'
log('notifications', 'notification.scheduled', 'Reminder in 30 s', { identifier, trigger }, { span: identifier })

// shell side (actions, setup)
context.log('push.received', `Push: ${title}`, payload)
```

First adopters: network (`network.request` / `network.response` / `network.failed` with method, URL, status, duration, sizes, headers, and offline or latency applied), notifications (scheduled, delivered, presented per handler, responded, cancelled, token issued), location (route start/stop, permission-denied fixes), and the four plugins that keep a `LogEntry[]` today.

**Tier 3: app runtime capture.** A built-in app module (like the network plugin's `app.ts`) wraps `console.*`, `window.onerror` and `unhandledrejection`, plus the `CrashReport` boundary, into `console.log|warn|error` and `app.error` events with the stack.

**Noise control.** High-frequency sources (motion readings, a location route at 1 Hz, battery `animate`) would swamp the log. Two mechanisms: `state` diffs are `debug` and coalesced per plugin key within 250ms (the last value wins, with `repeat`), and a plugin can list `logIgnore: ['readings']` state keys that never produce diffs. The UI hides `debug` by default.

## Storage and retention

- **Shell:** in-memory ring of 5,000 events. Nothing in localStorage.
- **Server memory:** ring of 50,000 events, the query path.
- **Disk:** append-only `node_modules/.cache/web-sim/events.jsonl`, rotated at 20 MB keeping one previous file. Loaded into the ring on server start, so the self-restart on code changes keeps history. Living in `node_modules/.cache` keeps it out of git with no `.gitignore` change.
- **Payloads:** `data` capped at 8 KB per event. Network bodies are off by default; a `captureBodies` toggle in the network panel stores the first 64 KB of text bodies.
- **Clearing:** `web-sim logs --clear`, a Clear button in the drawer, and optionally `clearOnLaunch` in config.
- **Migration:** the per-plugin `log` fields leave plugin state (shrinking what is persisted on every `set`); their panels show `<Log source="contacts" />`, a filtered view of the unified log.

## Query API

One filter type used by the UI, HTTP and CLI:

```ts
type EventQuery = {
  source?: string[]          // 'network', 'notifications'
  kind?: string[]            // globs: 'network.*', 'ui.dialog.*'
  level?: Level              // minimum
  actor?: Actor[]
  run?: number | 'current' | 'previous'
  span?: string
  since?: number | string    // id, epoch ms, or '5m'
  until?: number | string
  text?: string              // substring of summary and data
  where?: string[]           // 'data.status>=400', 'data.url~api'
  limit?: number             // default 200, newest last
}
```

HTTP on the dev server:

- `GET /__web-sim/events?kind=network.*&level=warn&since=5m` returns JSON
- `GET /__web-sim/events/stream?...` returns Server-Sent Events: matching history, then live
- `DELETE /__web-sim/events` clears
- `GET /__web-sim/events/kinds` lists sources and kinds with counts

`where` deliberately stays tiny (`=`, `!=`, `>`, `>=`, `<`, `<=`, `~` contains, on a dotted path) rather than a query language. Anything fancier is `--json | jq`.

## CLI

```sh
web-sim logs                                 # last 50, one line each
web-sim logs network                         # positional: a source or kind glob
web-sim logs 'ui.dialog.*' --run current
web-sim logs --level warn --since 2m
web-sim logs network --where 'status>=400'
web-sim logs --span req-42                   # one request's whole story
web-sim logs -f                              # follow
web-sim logs --json | jq ...                 # NDJSON, one event per line
web-sim logs --kinds                         # what can be filtered on
web-sim logs --clear
```

Human output: `12:04:31.218  network  GET /api/todos → 200 (184 ms)`, coloured by level, with an `[app]`/`[cli]` marker when the actor is not the app.

Phase 2 adds `web-sim wait <kind> [--where ...] [--timeout 10s]`, which blocks until a matching event arrives and exits non-zero on timeout. That turns the log into an assertion tool for scripted scenarios and `scripts/try.mjs`: `web-sim run notifications push '{...}' && web-sim wait ui.banner.shown`.

## UI

A **Log drawer** along the bottom of the stage, toggled from the toolbar (a scroll icon with an error-count badge), resizable, open state remembered. The bottom rather than a section in the 300px plugin column because log rows need width. (As built, it moved to a column on the left of the stage; see below.)

- **Filter bar:** text search, source chips with counts, minimum level, run selector (This run / All), actor toggle, pause, clear. The filter state is an `EventQuery`, and a "Copy as CLI" button produces the matching `web-sim logs ...` command.
- **Rows:** virtualised; time, source icon, summary. Spans fold into one row (a request shows method, URL, status and duration; it shows as pending until the response). Launch events draw a divider between runs.
- **Detail:** click a row to expand its `data` as a tree (reusing the panel kit's `Tree` and `CodeBlock`), with copy buttons.
- **In panels:** `<Log source="…" kind="…" />` replaces the current `LogEntry[]` prop, so each plugin's panel keeps its own small recent-activity list, drawn from the same data.

## Phasing

1. **Core:** `SimEvent`, `log()` in `web-sim/runtime` and `context.log`, shell `EventLog`, tier 1 instrumentation of `HostStore` / `PluginStore` / control, server `EventStore` with JSONL, HTTP endpoints, `web-sim logs` with filters, `--json` and `-f`. Network plugin events.
2. **UI and migration:** the drawer, `<Log source>` in panels, moving biometrics/contacts/calendar/photos off `appendLog`, notifications and location semantic events, console and error capture.
3. **Scripting:** `web-sim wait`, `try.mjs` steps that assert on events, export of a run as a file (and possibly HAR for network).

## Open questions for you

Resolved: see Decisions on the open questions below.

1. **Disk persistence:** keep history across server restarts in `node_modules/.cache` (recommended), or memory only?
2. **Network bodies:** off by default with a panel toggle (recommended), or always captured up to a cap?
3. **Console capture:** include the app's `console.*` in the log (recommended, with `log` level hidden by default), or leave that to Chrome DevTools?
4. **Drawer placement:** bottom drawer (recommended) or a pinned "Log" section in the side panel column?
5. **State diffs:** log every plugin `set` at debug level (recommended, it's what makes CLI-vs-panel-vs-app changes traceable), or only explicit semantic events?

## Decisions on the open questions

An independent review (2 Dec 2026, checked against the code at `7d9b655`) agrees with four of the five recommendations, reverses one (console levels), and adds a condition to each.

| # | Question | Decision | Why, and the condition |
|---|---|---|---|
| 1 | Disk persistence | **Yes, JSONL on disk**, but one file per dev server: `node_modules/.cache/web-sim/<port>/events.jsonl` | The self-restart only fires when web-sim's own `src/node` or `src/devices` changes (`superviseServer`), so app developers never hit it. The real win is post-mortem: `web-sim logs` after the tab or server has gone. A single shared `events.jsonl` would interleave two servers' writes; Vite's `cacheDir` is already per port (`server.ts:90`), so follow that. On start, read only the tail that fits the 50,000 ring. Drop `clearOnLaunch`: `--run current` already scopes a query to one launch. |
| 2 | Network bodies | **Off by default**, toggle kept, but as plugin state (`captureBodies`) so `web-sim set network captureBodies=true` works | CLAUDE.md requires every panel control to be reachable from the CLI. Off by default because with decision 1 bodies land on disk, and because `response.clone()` doubles memory and never finishes on streams. When on: textual content types only, skip `text/event-stream`, 64 KB per body. Always redact `Authorization`, `Cookie` and `Set-Cookie` header values, captured bodies or not. |
| 3 | Console capture | **Yes, all of  console. *, with faithful levels** (`log`/`info` → info, `debug` → debug). Reverses the doc's "log level hidden by default" | The CLI is the main consumer: an agent driving `web-sim` cannot open Chrome DevTools, so `web-sim logs console` is the only way it sees the app's output. Hiding `console.log` hides the most useful events. Two conditions: install the wrapper before any app module runs (first import in `src/client/app/main.tsx`), and add web-sim's package root to Vite's `server.sourcemapIgnoreList` so DevTools still shows the app's own call site, not the wrapper. Linked workspace installs resolve outside `node_modules`, so the default ignore list misses them. |
| 4 | Drawer placement | **Bottom drawer, under the stage only**; the 300 px panel column keeps full height. Closed by default. *Changed since:* the log is now a column left of the stage, not a bottom drawer | Log rows need width, as the doc says. The device already rescales to fit the stage (`fitScale` in `Shell.tsx`), so a drawer shrinks the phone rather than clipping it. Per-plugin `<Log source>` in panels covers the side-column case. |
| 5 | State diffs | **Yes, every  set  at debug level**, but log changed keys with large values elided, not a JSON blob cut at 8 KB | A blob cut mid-way no longer parses. Replace strings over 1 KB with a marker like `"<string 34 KB>"` per value. The actor on each diff is not free today; see review item 1. Diffs are not enough on their own: the storage plugin's state is two counters (`secureStore`, `files`), so only semantic events say what the app wrote. |

## Review findings

The chokepoint bet holds: `HostStore` and `PluginStore.set`/`run` really are where nearly every change passes, and the facts in "What the code does today" check out. Six things need changing before it is built, the first two in phase 1.

1. **The actor is not known at the call site yet.** `PluginStore.set(id, patch)` and `run(id, action, args)` take no caller, and the panel's `set` is the same context object that `setup` timers use (`PluginPanels.tsx:51` calls `store.context(plugin)`). Fix it at the entry points, not in every caller: the host the app iframe reaches through `__webSimHost` is wrapped to tag `app`; `PluginPanels` builds a `user`-tagged context; `control.ts` tags `cli`; `setup` contexts tag `system`; `onPress` tags `user`. `PluginStore.run` makes a fresh context per call that carries the run's cause, so sets inside an async action (battery `animate`) are still attributed to whoever ran it. A sync "current actor" variable would lose that after the first `await`.
2. **Add  cause , not just  actor .** `actor: cli` says who; a `cause` field naming the `cli.command` or `<plugin>.action` event that led to a change says why, and lets `web-sim logs --span` show a command and everything it set. With per-run contexts from item 1, this is one more field on the same context.
3. **Two tabs double-apply CLI commands today.** `controlChannel` broadcasts each command with `server.ws.send` and takes the first reply (`src/node/control.ts`), so every open tab runs it, and both write the same localStorage keys. Logged in the tab, each command appears once per tab. Log `cli.command` on the server, once, with its result; tab events carry its id as `cause`. Separately, the control relay should target one tab; that is an existing bug, not this proposal's.
4. **Drop  source ; derive it from  kind .** `kind` is already source-first, and the two disagree in the doc (dialog kinds are `ui.*` but the source list says `sim`). One field means the CLI's positional argument is just a kind glob, `network` meaning `network.*`.
5. **Make the CLI and query paths agree.** The CLI example uses `--where 'status>=400'` and the query comment uses `data.status>=400`. Resolve paths against `data` with the prefix optional.
6. **Log the plugin event channel.** `PluginStore.emit` (app ↔ panel messages, such as a notification push reaching the app) is a third chokepoint the tier 1 table misses. Log it at debug level as `<plugin>.event`.

Smaller points: the fetch wrapper in `plugins/network/app.ts` only gates requests today and never sees the response, so request/response events are new code, not free (still small; XHR needs a `loadend` listener). The noise worry is smaller than stated: the fastest timers are motion at 2 Hz and location at 1 Hz, and motion readings are not in plugin state at all, so the `logIgnore: ['readings']` example names a key that does not exist. Keep coalescing, but it is not urgent.

## Revised phasing

Move the CLI's payoff earlier: console capture and `web-sim wait` go into phase 1, the drawer stays in phase 2.

1. **Core, CLI first:** everything in the doc's phase 1, plus actor and `cause` through per-entry-point contexts (review items 1–2), `cli.command` logged on the server, console and error capture (decision 3), and `web-sim wait`. `wait` is a filtered read of the SSE stream that phase 1 already builds, and it turns the log into assertions for scripts straight away.
2. **UI and migration:** the drawer, `<Log source>` in panels, moving biometrics, contacts, calendar and photos off `appendLog`, notification and location semantic events. The four panels' logs survive reloads today through localStorage; after migration they rely on the server backfill, so land that backfill before removing the `log` fields.
3. **Scripting extras:** `try.mjs` steps that assert on events, exporting a run as a file, HAR for network.
## Phase 1 as built

Built on the `event-log` branch. What differs from the sections above, and what is left for later:

- **Schema.** `source` is gone (derived from `kind`), `cause` is added, and `repeat` is not used yet: nothing is coalesced. Types and the one filter live in `src/node/events/shared.ts`, which the shell, the server and the CLI share.
- **Actor and cause.** Each entry point passes an `Origin` (`{actor, cause}`): `PluginStore.set`/`emit` default to the app (which reaches them through the host with no origin), panels and overlays pass `user`, `setup`/`appStarted` contexts `system`, the control handler `cli` with the command's span. `PluginStore.run` logs `<plugin>.action` with a span of its own and gives the action a fresh context whose `cause` is that span, so changes after an `await` are still attributed. `--span` follows causes transitively: `web-sim logs --span cli-…` shows the command, the action it ran and what that action set.
- **Two tabs.** Fixed rather than worked around: each shell announces itself (`web-sim:shell`) on load, reconnect, focus and becoming visible, and the server sends each control command to the tab used last, falling back to all tabs only before any has announced. `cli.command`, `cli.result` and `cli.failed` are logged once, on the server. Read-only commands (`state`, `plugins`) are logged at debug level.
- **Runs.** Each tab counts its own runs; the server maps `<tab>:<run>` to a global run number. Events a tab logs before its first launch join the newest run. After a server restart a tab that did not reload starts a new global run with its next event.
- **Payloads.** No 8 KB cut: every string over a limit is replaced by a marker (`<string 34 KB>`), arrays and objects stop at 100 entries and depth 6. The limit is 1 KB by default, 4 KB for console arguments, 64 KB for network bodies. Dialog events leave out the photo picker's thumbnails and the camera's feeds.
- **Levels.** `web-sim logs` hides debug unless a kind or a span is named. Plugin state changes are debug, except where the plugin sets `logState` (permissions: info); `logIgnore` drops keys. Network: request debug, response info (warn from 400), failed error (warn when the network panel is offline).
- **`wait`.** Looks back to the last state-changing CLI command, so `web-sim run … && web-sim wait …` holds when the event came first; `--since now` only takes new events. Exits 1 at `--timeout` (default 10s).
- **`--kinds`** lists the kinds seen, with counts. Plugins cannot declare kinds ahead of time yet.
- **Ordering.** Queries return events in time order; a tab's batch reaches the server up to 100 ms after the server's own `cli.*` events. Live streams (`-f`, `wait`) are in arrival order.
- **Not in phase 1:** the drawer and `<Log source>`, the shell backfill, notifications and location semantic events, moving the four `appendLog` plugins over, coalescing.

## Phase 2, part 1: the drawer as built

- **Where:** a scroll button in the toolbar opens the log in a column on the left of the stage (`LogDrawer.tsx`). The phone scales to fit between it and the plugin panel column. The log is closed by default. Its open state and width (dragged from its right edge, 300 px to 60% of the window, 440 px by default) are remembered, in `web-sim:log-open` and `web-sim:log-width` (which replaces `web-sim:log-height`).
- **Data:** the shell reads the server's log, not its own ring, over the same Server-Sent Events stream as `web-sim logs -f` (`logFeed.ts`): the newest 5,000 events, then each one as it is stored. That gives the drawer the server's ids and runs, the CLI's commands and other tabs' events, and history from before the tab loaded, with no separate backfill. When the server restarts, the stream reconnects and events already shown are skipped by id.
- **Filters:** text (kind, summary and data), lowest level (info by default), this run or all runs, who caused it, and source chips with counts. "Copy as CLI command" gives the matching `web-sim logs` command; pause freezes the list; clear empties the log on the server.
- **Rows:** drawn only where they show, newest at the bottom, following new rows until you scroll up ("Newest" jumps back). A span's events fold into the row of its first (a request shows its response, a dialog its answer, a command its result), with a count. A request with no response yet says "pending". Launches draw a divider per run. A row shows its time, an icon for its source (the kind up to the first dot; a plugin's own source gets a dot) and its summary; hovering it shows the full kind and summary. Warnings and errors are tinted, icon included; rows not caused by the app say who caused them.
- **Details:** clicking a row opens every event of its span inline under the row, pushing later rows down, the ones the level filter hides too, with level, actor, run and tab, span, cause, id and the data as JSON, plus a button that copies them as JSON.
- **Badge:** the toolbar button counts errors in this tab's current run since the drawer was last open.
- **Runs:** a tab's run count is now kept in `sessionStorage`, so a reloaded shell no longer reuses its last run numbers.
- **Still to do in phase 2:** `<Log source>` in panels, moving biometrics, contacts, calendar and photos off `appendLog`, notifications and location events.
