# `src/ui/sidePanel/components/bookmarks/client/state.ts`

## Purpose
Holds the client-side UI state structure and pure filter, grouping, and reconciliation selectors for the Bookmarks webview.

## Exports
- `BookmarksClientState` — state shape (`config`, `mode`, `bookmarks`, `trashedBookmarks`, `categories`, `activeCategoryId`, `searchQuery`, `categoryFilter`, `groupBy`, `collapsedCategories`, `collapsedFiles`, `selectedBookmarkIds`, `previewBookmarkId`, `wordWrap`).
- `CategoryBookmarkGroup`, `FileBookmarkGroup` — grouping output interfaces.
- `createInitialBookmarksState(config): BookmarksClientState` — constructs default state seeded with the built-in `General` category.
- `isTrashViewActive(state): boolean` — returns `true` only when `mode === 'full'` and `categoryFilter === BOOKMARKS_FILTER_IDS.TRASH`.
- `reconcileStateAfterSync(state): void` — resets deleted category filters to `ALL`, prunes removed IDs from `selectedBookmarkIds`/`previewBookmarkId`, and auto-selects the first visible bookmark for preview in Full Mode when none is selected.
- `getFilteredActiveBookmarks(state): BookmarkItem[]` — filters active bookmarks by category and (in Full Mode) by live search across `fileName`, `note`, `tags`, and `lines`.
- `getFilteredTrashedBookmarks(state): TrashedBookmarkItem[]` — filters trashed bookmarks by live search in Full Mode.
- `groupBookmarksByCategory(categories, bookmarks, explicitCategoryId?): CategoryBookmarkGroup[]` — groups bookmarks under categories in declaration order.
- `groupBookmarksByFile(bookmarks): FileBookmarkGroup[]` — groups bookmarks by full file path in first-seen order.
