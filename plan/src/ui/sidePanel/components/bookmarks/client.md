# `src/ui/sidePanel/components/bookmarks/client.ts`

## Purpose
Typed client-side webview script for the `bookmarks` component (type-checked with DOM libs via `tsconfig.webview.json`, bundled by `esbuild` to `dist/webview/bookmarks/client.js`, and loaded via `<script nonce="..." src="...">`).

## Behavior
1. **Initialization**: Reuses `window.__hkVsCodeApi` (calling `acquireVsCodeApi()` once if not yet initialized), exits silently if `#bookmarks-view` or `#bookmarks-list` is missing, and reads `window.__hkBookmarksBootstrap.config` (falling back to `DEFAULT_BOOKMARKS_CONFIG`).
2. **Tab Visibility**: Listens for the `hk-topbar-tab-change` window event emitted by `topBar/client.ts` and toggles `.is-hidden` on `#bookmarks-view` whenever `actionId !== TOP_BAR_ITEM_IDS.BOOKMARKS`.
3. **Bookmark Rendering (`syncBookmarks`)**:
   - Replaces existing `.hk-bookmark-card` nodes in `#bookmarks-list`, updates `#bookmarks-count`, toggles `.is-hidden` on `#clear-bookmarks-btn` when empty, and toggles `#bookmarks-empty-state`.
   - For each `BookmarkItem`, renders an `<article class="hk-bookmark-card" data-bookmark-id="...">` with:
     - Clickable file basename and line-range badge (`L{start}` or `L{start}-{end}`) posting `{ type: 'openSelection', fileName, startLine, endLine }`.
     - `+ Chat` button (`currentConfig.addToChatLabel` / `addToChatTooltip`) posting `{ type: 'addBookmarkToChat', bookmarkId }`.
     - Remove `×` button (`.hk-bookmark-remove-btn`, `currentConfig.removeTooltip`) posting `{ type: 'removeBookmark', bookmarkId }`.
     - `<pre class="hk-bookmark-code">` code preview populated strictly via `textContent` (`bookmark.lines.join('\n')`).
4. **Clear All & Config Updates**:
   - Clicking `#clear-bookmarks-btn` posts `{ type: 'clearBookmarks' }`.
   - Handles `{ type: 'updateBookmarksConfig', config }` to update the header title, clear-all label/tooltip, empty-state text, and re-render existing cards with updated action labels/tooltips.
