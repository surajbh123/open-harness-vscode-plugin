# `src/ui/sidePanel/components/topBar/client.ts`

## Purpose
Typed client-side webview script for the `topBar` component (type-checked with DOM libs via `tsconfig.webview.json`, bundled by `esbuild` to `dist/webview/topBar/client.js`, and loaded via `<script nonce="..." src="...">`).

## Behavior
1. **Initialization**: Reuses the shared `window.__hkVsCodeApi` handle (acquiring it once if absent) and reads `window.__hkTopBarBootstrap` (`config` and `icons`), defaulting `currentTopBarConfig` to `{ title: SIDE_PANEL.TITLE, items: [] }` (`src/constants.ts`) when `bootstrap.config` is omitted (the initial UI is server-rendered; `renderTopBar` also falls back to `SIDE_PANEL.TITLE` when `config.title` is falsy).
2. **Delegated Clicks & Bookmarks Double-Click**: Listens for clicks and double-clicks on `button[data-topbar-id]` inside `#hk-topbar-actions` (ignoring buttons whose ID is not in `currentTopBarConfig`):
   - **Bookmarks (`TOP_BAR_ITEM_IDS.BOOKMARKS`)**:
     - Single click when hidden immediately opens Bookmarks in `'split'` mode (top half of the prompt window), dispatching `hk-topbar-tab-change` with `{ actionId: 'bookmarks', bookmarksMode: 'split' }` and posting `topBarAction`.
     - Single click when already open (`'split'` or `'full'`) schedules a short (`220ms`) close timer back to Chat (`'hidden'`) so a double-click can cancel it without flicker.
     - Double click (`dblclick`) cancels any pending close timer and opens Bookmarks in `'full'` mode (its own full window), dispatching `hk-topbar-tab-change` with `bookmarksMode: 'full'` and posting `topBarAction`.
   - **Other items**: Cancels any pending Bookmarks timer; updates `currentTopBarConfig`, `.is-active`, and `aria-pressed` for `tab` (mutually exclusive, always posting `active: true`, `bookmarksMode: 'hidden'`, and dispatching `hk-topbar-tab-change` on `window`) and `toggle` (independent boolean flip) items, leaves `active` `undefined` for `action` items, and posts `{ type: 'topBarAction', actionId, active, bookmarksMode }` to the extension host.
   - **Header Mode Requests**: Listens for `hk-bookmarks-mode-request` on `window` (emitted when double-clicking the Bookmarks header) to switch between `'split'`, `'full'`, and `'hidden'` and sync the update to the extension host.
3. **Runtime Sync**: Ignores messages without a string `type`; handles `{ type: 'updateTopBarConfig', config }` (when `config` is present) to re-render the title and enabled items dynamically (skipping items with `enabled === false`), and `{ type: 'setTopBarActiveItem', actionId, bookmarksMode }` (when `actionId` is a string) to cancel any pending Bookmarks timer, update `currentTopBarConfig`, `bookmarksViewMode`, and active tab DOM state, and dispatch `hk-topbar-tab-change`.
