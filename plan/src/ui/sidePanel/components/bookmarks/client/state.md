---
source: src/ui/sidePanel/components/bookmarks/client/state.ts
runtime: webview
layer: state
domain: bookmarks
tier: standard
status: active
stability: internal
summary: Defines client-side Bookmarks UI state and pure selectors for filtering, category/file grouping, and post-sync state reconciliation.
keywords: [bookmarks, client-state, selectors, filtering, grouping, reconciliation]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - BookmarksClientState
  - CategoryBookmarkGroup
  - FileBookmarkGroup
  - createInitialBookmarksState
  - isTrashViewActive
  - reconcileStateAfterSync
  - getFilteredActiveBookmarks
  - getFilteredTrashedBookmarks
  - groupBookmarksByCategory
  - groupBookmarksByFile
depends_on:
  - src/constants.ts
type_depends_on:
  - src/stateStore/bookmarkTypes.ts
  - src/ui/sidePanel/components/bookmarks/config.ts
used_by_count: 4
used_by:
  - src/ui/sidePanel/components/bookmarks/client.ts
  - src/ui/sidePanel/components/bookmarks/client/listRenderer.ts
  - src/ui/sidePanel/components/bookmarks/client/previewPane.ts
  - src/ui/sidePanel/components/bookmarks/client/toolbarController.ts
doc_hash: b50edd692003
---

# `src/ui/sidePanel/components/bookmarks/client/state.ts`

## Purpose
Defines the in-memory `BookmarksClientState` structure and pure filtering, grouping, and post-sync reconciliation helpers shared across all Bookmarks webview sub-controllers.
- **Out of scope:** DOM manipulation and event handling (`toolbarController.ts`, `listRenderer.ts`, `previewPane.ts`), host persistence (`src/stateStore/bookmarkStore.ts`), and formatting/syntax highlighting (`formatters.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `createInitialBookmarksState(config)`: Returns initial state in `'hidden'` mode seeded with the built-in `General` category (`DEFAULT_BOOKMARK_CATEGORY`, `createdAt: 0`, `isDefault: true`), `categoryFilter: ALL`, `groupBy: 'file'`, empty collapse/selection `Set`s, `previewBookmarkId: null`, and `wordWrap: false`.
- `reconcileStateAfterSync(state)`: Mutates `state` in place after a host snapshot or mode switch — resets `categoryFilter` to `ALL` if the selected category was removed, prunes deleted bookmark IDs from `selectedBookmarkIds`, clears stale `previewBookmarkId`, and auto-selects the first visible bookmark for preview when in Full Mode outside Trash view.
- `getFilteredActiveBookmarks(state)`: Filters by selected category (ignoring `ALL`/`TRASH`) and applies case-insensitive live search across `fileName`, `note`, `tags`, and `lines` **only when `state.mode === 'full'`**.
- `getFilteredTrashedBookmarks(state)`: Applies case-insensitive live search across `fileName`, `note`, `tags`, and `lines` (returning a shallow copy when the search query is empty).
- `groupBookmarksByCategory(categories, bookmarks, explicitCategoryId?)`: Buckets bookmarks in category declaration order, routing any unknown `categoryId` to `categories[0]`, and omits empty buckets unless `explicitCategoryId` matches.
- `groupBookmarksByFile(bookmarks)`: Groups bookmarks by full `fileName` preserving first-seen order.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `BookmarksClientState` | interface | `src/ui/sidePanel/components/bookmarks/client/listRenderer.ts`, `src/ui/sidePanel/components/bookmarks/client/previewPane.ts`, `src/ui/sidePanel/components/bookmarks/client/toolbarController.ts` |
| `CategoryBookmarkGroup` | interface | _local / re-exported_ |
| `FileBookmarkGroup` | interface | _local / re-exported_ |
| `createInitialBookmarksState` | `(config: BookmarksConfig) -> BookmarksClientState` | `src/ui/sidePanel/components/bookmarks/client.ts` |
| `isTrashViewActive` | `(state: BookmarksClientState) -> boolean` | `src/ui/sidePanel/components/bookmarks/client/listRenderer.ts` (`render()`); `src/ui/sidePanel/components/bookmarks/client/previewPane.ts` (`render()`); `src/ui/sidePanel/components/bookmarks/client/toolbarController.ts` (`createToolbarController()`, `render()`) |
| `reconcileStateAfterSync` | `(state: BookmarksClientState) -> void` | `src/ui/sidePanel/components/bookmarks/client.ts` (`module`, `setViewMode()`) |
| `getFilteredActiveBookmarks` | `(state: BookmarksClientState) -> BookmarkItem[]` | `src/ui/sidePanel/components/bookmarks/client/listRenderer.ts` (`render()`); `src/ui/sidePanel/components/bookmarks/client/toolbarController.ts` (`render()`) |
| `getFilteredTrashedBookmarks` | `(state: BookmarksClientState) -> TrashedBookmarkItem[]` | `src/ui/sidePanel/components/bookmarks/client/listRenderer.ts` (`render()`); `src/ui/sidePanel/components/bookmarks/client/toolbarController.ts` (`render()`) |
| `groupBookmarksByCategory` | `(categories, bookmarks, explicitCategoryId?) -> CategoryBookmarkGroup[]` | `src/ui/sidePanel/components/bookmarks/client/listRenderer.ts` (`render()`) |
| `groupBookmarksByFile` | `(bookmarks: readonly BookmarkItem[]) -> FileBookmarkGroup[]` | `src/ui/sidePanel/components/bookmarks/client/listRenderer.ts` (`buildCategoryCard()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `BOOKMARKS_FILTER_IDS`, `DEFAULT_BOOKMARK_CATEGORY`
- **Internal type-only dependencies:**
  - `src/stateStore/bookmarkTypes.ts` — `BookmarkCategory`, `BookmarkItem`, `TrashedBookmarkItem`
  - `src/ui/sidePanel/components/bookmarks/config.ts` — `BookmarksConfig`, `BookmarksGroupBy`, `BookmarksViewMode`
<!-- AUTO:DEPS:END -->

- **State & Storage:** Pure in-memory webview client state; no persistence or `postMessage` calls.

## Invariants & Gotchas
- **Runtime boundary:** Webview module; must only import shared constants and `import type` definitions (never `vscode` or runtime store classes).
- **Split Mode ignores search query:** `getFilteredActiveBookmarks` intentionally ignores `state.searchQuery` when `state.mode !== 'full'` so Split Mode remains a simple category view even if the user previously searched in Full Mode.
- **Trash view guard:** `isTrashViewActive(state)` requires **both** `state.mode === 'full'` and `state.categoryFilter === BOOKMARKS_FILTER_IDS.TRASH`, preventing Trash from ever rendering in Split Mode.
- **In-place mutation in reconciliation:** `reconcileStateAfterSync` mutates `state` and its `selectedBookmarkIds` `Set` directly so all sub-controllers holding the same state reference stay synchronized.

## Change Coupling
- **Code siblings:** Consumed by `client.ts`, `toolbarController.ts`, `listRenderer.ts`, and `previewPane.ts`; bookmark entity shapes come from `src/stateStore/bookmarkTypes.ts` and filter sentinel IDs from `src/constants.ts`.
