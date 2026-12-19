---
source: src/ui/sidePanel/components/bookmarks/client.ts
runtime: webview
layer: webview-ui
domain: bookmarks
tier: full
status: active
stability: internal
summary: Browser-bundled entry point for the Bookmarks webview component that initializes state, wires UI controllers, and bridges top-bar events with host messages.
keywords: [bookmarks, webview-client, entry-point, view-mode, postmessage, custom-events]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports: []
depends_on:
  - src/constants.ts
  - src/ui/sidePanel/components/bookmarks/client/listRenderer.ts
  - src/ui/sidePanel/components/bookmarks/client/previewPane.ts
  - src/ui/sidePanel/components/bookmarks/client/state.ts
  - src/ui/sidePanel/components/bookmarks/client/toolbarController.ts
  - src/ui/sidePanel/components/bookmarks/config.ts
  - src/ui/sidePanel/components/shared/client/vscodeApi.ts
used_by_count: 0
used_by: []
doc_hash: 6f6809b965c8
---

# `src/ui/sidePanel/components/bookmarks/client.ts`

## Purpose
Browser-bundled IIFE entry point (`dist/webview/bookmarks/client.js`) for the Bookmarks webview component. Acquires the shared VS Code webview API, initializes `BookmarksClientState`, wires the toolbar, list, and preview pane sub-controllers, and coordinates top-bar mode events with extension host messages.
- **Out of scope:** Pure state/filter logic (`src/ui/sidePanel/components/bookmarks/client/state.ts`), toolbar DOM binding (`src/ui/sidePanel/components/bookmarks/client/toolbarController.ts`), list DOM rendering (`src/ui/sidePanel/components/bookmarks/client/listRenderer.ts`), Code Preview Pane logic (`src/ui/sidePanel/components/bookmarks/client/previewPane.ts`), and host-side message handling (`src/ui/sidePanel/sidePanelProvider.ts`).

## Data Flow
`Host (sidePanelProvider)` --(msg: `syncBookmarks` / `updateBookmarksConfig`)--> `window.addEventListener('message')` --> `reconcileStateAfterSync(state)` --> `renderAll()` --> `toolbar.render()` + `listRenderer.render()` + `previewPane.render()`

`User Action (Toolbar / List / Preview)` --> `postMessage(BookmarksWebviewToExtensionMessage)` --> `vscode.postMessage()` --> `Host`

`Header Controls (Collapse / Close / Dblclick)` --(CustomEvent: `hk-bookmarks-mode-request`)--> `TopBar Client` --(CustomEvent: `hk-topbar-tab-change`)--> `setViewMode()` --> `renderAll()`

## State Machine & Lifecycle
- **View Modes (`state.mode`):** `'hidden'` (initial) <-> `'split'` (half-height above Chat) <-> `'full'` (full side-panel workspace).
- **Collapse State (`isCollapsed`):** Boolean local to the header bar (`false` initially); collapses `#bookmarks-view` to its header row via `.is-collapsed`.
- **Transitions & Guards:**
  - Early exits immediately on startup if `#bookmarks-view` or `#bookmarks-list` is absent from the DOM.
  - Entering `'hidden'` or `'full'` via `setViewMode()` resets `isCollapsed` to `false`.
  - Clicking `#bookmarks-collapse-btn` while in `'full'` mode dispatches `hk-bookmarks-mode-request` (`{ mode: 'split' }`) before collapsing so Chat becomes visible below.
  - Clicking `#bookmarks-close-btn` resets `isCollapsed` to `false` and dispatches `hk-bookmarks-mode-request` (`{ mode: 'hidden' }`).
  - Double-clicking `.hk-bookmarks-header` (outside any `<button>`) toggles between `'full'` and `'split'` via `hk-bookmarks-mode-request`.
  - Receiving `hk-prompt-message-sent` on `window` while in `'split'` mode and expanded (`!isCollapsed`) collapses the Bookmarks pane (`setCollapsed(true)`) so the harness response in Chat below is unobstructed.

## Public Contract & References
### Behaviour & Side Effects
- Executes as a self-invoking function with no module exports; caches or acquires `window.__hkVsCodeApi` and reads `window.__hkBookmarksBootstrap?.config` (falling back to `DEFAULT_BOOKMARKS_CONFIG`).
- Wires `onFilterByTag` on `listRenderer` to toggle the Live Search input via `toolbar.setSearchValue(state.searchQuery === tag ? '' : tag)` and trigger `renderAll()`.
- Registers DOM listeners on `#bookmarks-collapse-btn`, `#bookmarks-close-btn`, `.hk-bookmarks-header`, and `window` (`hk-topbar-tab-change`, `hk-prompt-message-sent`, `message`).

<!-- AUTO:REFS:START -->
_No TypeScript exports._
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `TOP_BAR_ITEM_IDS`
  - `src/ui/sidePanel/components/bookmarks/client/listRenderer.ts` — `createListRenderer`
  - `src/ui/sidePanel/components/bookmarks/client/previewPane.ts` — `createPreviewPane`
  - `src/ui/sidePanel/components/bookmarks/client/state.ts` — `createInitialBookmarksState`, `reconcileStateAfterSync`
  - `src/ui/sidePanel/components/bookmarks/client/toolbarController.ts` — `createToolbarController`
  - `src/ui/sidePanel/components/bookmarks/config.ts` — `BookmarksConfig`, `BookmarksExtensionToWebviewMessage`, `BookmarksViewMode`, `BookmarksWebviewToExtensionMessage`, `DEFAULT_BOOKMARKS_CONFIG`
  - `src/ui/sidePanel/components/shared/client/vscodeApi.ts` — `getVsCodeApi`
<!-- AUTO:DEPS:END -->

- **State & Storage:** Holds ephemeral `BookmarksClientState` and `isCollapsed` in webview memory; canonical bookmarks and categories are owned by the extension host and pushed via `syncBookmarks`.
- **DOM Bootstrap Globals:** Reads `window.__hkVsCodeApi` and `window.__hkBookmarksBootstrap` injected by `src/ui/sidePanel/components/bookmarks/script.ts`.

### Webview Messaging
| Direction | Message / Event Type | Payload | Handler / Emitter |
|---|---|---|---|
| `host -> webview` | `syncBookmarks` | `{ bookmarks, trashedBookmarks, categories?, activeCategoryId? }` | `window` `message` listener |
| `host -> webview` | `updateBookmarksConfig` | `{ config }` | `applyConfig()` |
| `webview -> host` | `BookmarksWebviewToExtensionMessage` | Delegated from toolbar, list, and preview controllers | `postMessage()` |
| `webview <-> webview` | `hk-bookmarks-mode-request` (CustomEvent) | `{ mode: BookmarksViewMode }` | Dispatched by header collapse/close/dblclick |
| `webview <-> webview` | `hk-topbar-tab-change` (CustomEvent) | `{ actionId?, bookmarksMode? }` | `window` listener calling `setViewMode()` |
| `webview <-> webview` | `hk-prompt-message-sent` (CustomEvent) | *(none)* | `window` listener collapsing Bookmarks when `state.mode === 'split' && !isCollapsed` |

## Invariants & Gotchas
- **Runtime boundary:** Runs strictly in the browser webview bundle; never import `vscode` or Node built-ins.
- **Shared VS Code API singleton:** Must reuse `window.__hkVsCodeApi` if already acquired by another side-panel component script, because `acquireVsCodeApi()` throws if called more than once per webview document.
- **Category preservation on partial sync:** `syncBookmarks` only overwrites `state.categories` when `data.categories` is non-empty and only updates `state.activeCategoryId` when truthy, preventing an empty payload from wiping the seeded `General` category.
- **Button double-click guard:** `.hk-bookmarks-header` ignores `dblclick` events originating inside a `<button>` (`target.closest('button')`) so rapid clicks on header action buttons do not accidentally toggle Split/Full mode.

## Change Coupling
- **Code siblings:** `hk-topbar-tab-change` and `hk-bookmarks-mode-request` CustomEvent names and detail shapes are coupled with `src/ui/sidePanel/components/topBar/client.ts`; `hk-prompt-message-sent` is dispatched by `src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts` and `optionsController.ts`; message unions live in `src/ui/sidePanel/components/bookmarks/config.ts`.
- **Companion assets:** Element IDs (`#bookmarks-view`, `#bookmarks-list`, `#bookmarks-empty-state`, `#bookmarks-collapse-btn`, `#bookmarks-close-btn`) and classes (`.hk-bookmarks-header`, `.is-hidden`, `.is-split`, `.is-collapsed`) must match `src/ui/sidePanel/components/bookmarks/markup.ts` and `src/ui/sidePanel/components/bookmarks/styles/layout.css`.
- **Build bundle:** Bundled by `esbuild.js` to `dist/webview/bookmarks/client.js` and loaded by `src/ui/sidePanel/components/bookmarks/script.ts`.
