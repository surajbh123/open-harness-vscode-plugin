# `src/ui/sidePanel/components/bookmarks/client.ts`

## Purpose
Thin browser-bundled entry point for the Bookmarks webview component (`dist/webview/bookmarks/client.js`). Acquires the shared VS Code webview API, initializes `BookmarksClientState`, wires sub-controllers (`toolbarController`, `listRenderer`, `previewPane`), and coordinates top bar mode events and host messages.

## Behavior
1. Reads `window.__hkBookmarksBootstrap.config` (falling back to `DEFAULT_BOOKMARKS_CONFIG`) and initializes state via `createInitialBookmarksState`.
2. Instantiates `createToolbarController`, `createPreviewPane`, and `createListRenderer`, triggering `renderAll()` whenever local UI state changes.
3. Clicking a `#tag` pill toggles filtering the Live Search input by that tag.
4. Double-clicking the bookmarks header (outside buttons) dispatches `hk-bookmarks-mode-request` to toggle between `'split'` and `'full'`.
5. Listens for `hk-topbar-tab-change` to switch between `'hidden'`, `'split'`, and `'full'` modes, reconciling state and re-rendering.
6. Listens for host `message` events:
   - `syncBookmarks`: updates active bookmarks, `trashedBookmarks`, `categories`, and `activeCategoryId`, reconciles state, and calls `renderAll()`.
   - `updateBookmarksConfig`: updates `state.config` and `aria-label`, then re-renders.
