---
source: src/ui/sidePanel/components/topBar/client.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: standard
status: active
stability: internal
summary: Webview client controller handling top bar clicks, Bookmarks split/full mode disambiguation, dynamic re-rendering, and host sync.
keywords: [top-bar, webview-client, dom-events, bookmarks-mode, messaging, custom-events]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports: []
depends_on:
  - src/constants.ts
  - src/ui/sidePanel/components/shared/client/vscodeApi.ts
type_depends_on:
  - src/ui/sidePanel/components/bookmarks/config.ts
  - src/ui/sidePanel/components/topBar/config.ts
used_by_count: 0
used_by: []
doc_hash: b3eba6940c22
---

# `src/ui/sidePanel/components/topBar/client.ts`

## Purpose
Client-side webview script (bundled by `esbuild` to `dist/webview/topBar/client.js`) that hydrates the server-rendered top bar, handles delegated button clicks and Bookmarks single/double-click mode switching, synchronizes tab/config updates from the extension host, and broadcasts mode changes to sibling webview components.
- **Out of scope:** Server-side initial HTML generation (`src/ui/sidePanel/components/topBar/markup.ts`), script injection (`src/ui/sidePanel/components/topBar/script.ts`), extension-host message handling (`src/ui/sidePanel/sidePanelProvider.ts`), and Bookmarks UI rendering (`src/ui/sidePanel/components/bookmarks/`).

## Data Flow
`Top Bar Click / DblClick / hk-bookmarks-mode-request` --> `setActiveTab()` --> `window.dispatchEvent('hk-topbar-tab-change')` & `vscode.postMessage({ type: 'topBarAction', ... })` --> `Extension Host`

`Extension Host` --(msg: `updateTopBarConfig` / `setTopBarActiveItem`)--> `window.message` --> `renderTopBar()` / `setActiveTab()` --> `DOM & hk-topbar-tab-change`

## State Machine & Lifecycle
- **Bookmarks view modes (`bookmarksViewMode`):** `hidden` -> `split` -> `full` (and back to `hidden`)
- **Transitions & Guards:**
  - Single-clicking Bookmarks while `hidden` immediately transitions to `split`.
  - Single-clicking Bookmarks while `split` or `full` starts a `220ms` (`BOOKMARKS_CLICK_DELAY_MS`) timer before transitioning to `hidden` (switching active tab to `TOP_BAR_ITEM_IDS.CHAT`), ignoring `event.detail >= 2` clicks.
  - Double-clicking Bookmarks (`dblclick`) cancels any pending close timer and transitions directly to `full`.
  - Clicking any non-Bookmarks item, receiving `hk-bookmarks-mode-request`, or receiving `setTopBarActiveItem` cancels any pending Bookmarks close timer before updating state.

## Public Contract & References
### Behaviour & Side Effects
- **IIFE self-registration:** Executes immediately on script load with no module exports. Reuses or acquires `window.__hkVsCodeApi`, reads `window.__hkTopBarBootstrap` (`config` defaulting to `{ title: SIDE_PANEL.TITLE, items: [] }`, `icons` defaulting to `{}`), attaches `click`/`dblclick` listeners on `#hk-topbar-actions`, and registers `window` listeners for `hk-bookmarks-mode-request` and `message`.
- **Tab / toggle / action clicks:** Ignores clicks on unknown IDs; `tab` items are mutually exclusive (posting `active: true`, `bookmarksMode: 'hidden'` and dispatching `hk-topbar-tab-change`); `toggle` items flip `item.active`, `.is-active`, and `aria-pressed`; `action` items leave `active` `undefined`.
- **Dynamic re-rendering (`renderTopBar`):** Replaces `#hk-topbar-title` text (falling back to `SIDE_PANEL.TITLE` if falsy) and rebuilds `#hk-topbar-actions` children, skipping items with `enabled === false`.

<!-- AUTO:REFS:START -->
_No TypeScript exports._
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `SIDE_PANEL`, `TOP_BAR_ITEM_IDS`
  - `src/ui/sidePanel/components/shared/client/vscodeApi.ts` — `getVsCodeApi`
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/bookmarks/config.ts` — `BookmarksViewMode`
  - `src/ui/sidePanel/components/topBar/config.ts` — `TopBarConfig`, `TopBarConversationMeta`, `TopBarExtensionToWebviewMessage`, `TopBarItem`, `TopBarWebviewToExtensionMessage`
<!-- AUTO:DEPS:END -->

- **State & Storage:** In-memory webview state only (`currentTopBarConfig`, `topBarIcons`, `bookmarksViewMode`, `bookmarksClickTimer`).

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `topBarAction` | `{ type: 'topBarAction', actionId, active?, bookmarksMode }` | `handleTopBarClick()`, `handleTopBarDoubleClick()`, `hk-bookmarks-mode-request` listener |
| `host -> webview` | `updateTopBarConfig` | `{ type: 'updateTopBarConfig', config: TopBarConfig }` | `window` `message` listener -> `renderTopBar()` |
| `host -> webview` | `setTopBarActiveItem` | `{ type: 'setTopBarActiveItem', actionId: string, bookmarksMode?: BookmarksViewMode }` | `window` `message` listener -> `setActiveTab()` |

- **In-webview CustomEvents (on `window`):**
  - Emits `hk-topbar-tab-change` with `{ actionId: string, bookmarksMode: BookmarksViewMode }` whenever `setActiveTab()` runs.
  - Listens for `hk-bookmarks-mode-request` with `{ mode?: BookmarksViewMode }` (e.g., from Bookmarks header double-click or close button) to switch between `split`, `full`, and `hidden` and sync to the host.

## Security
- **Untrusted input:** Incoming `window` `message` payloads are guarded for non-null objects with a string `type` and required fields (`config` or string `actionId`).
- **Webview hardening:** Title text is assigned via `textContent`. Button icons use `innerHTML` via `resolveIconMarkup()`, which accepts either a raw string starting with `<svg` or a lookup key in `bootstrap.icons` — icon sources must remain host-trusted.

## Invariants & Gotchas
- **Runtime boundary:** Compiled with `tsconfig.webview.json` (DOM libs); must never import `vscode` or Node modules.
- **Single VS Code API acquisition:** Shares `window.__hkVsCodeApi` across all side panel webview scripts because `acquireVsCodeApi()` can only be called once per webview session.
- **Click/double-click flicker prevention:** The `220ms` close delay only applies when Bookmarks is already open (`split` or `full`), preventing a single click from closing the pane before the second click of a double-click arrives.
- **Bootstrap dependency:** Expects `window.__hkTopBarBootstrap` to be set by `src/ui/sidePanel/components/topBar/script.ts` prior to execution.

## Change Coupling
- **Code siblings:** `src/ui/sidePanel/components/topBar/config.ts` (message contracts and `TopBarConfig`), `src/ui/sidePanel/components/topBar/markup.ts` (matching DOM IDs/attributes), `src/ui/sidePanel/components/topBar/script.ts` (`window.__hkTopBarBootstrap`), `src/ui/sidePanel/components/bookmarks/config.ts` (`BookmarksViewMode`), and sibling listeners for `hk-topbar-tab-change` / emitters of `hk-bookmarks-mode-request`.
- **Companion assets:** `src/ui/sidePanel/components/topBar/styles.css` (`.hk-topbar-*`, `.is-active`).
