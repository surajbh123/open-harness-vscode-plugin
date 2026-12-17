# `src/ui/sidePanel/components/bookmarks/config.ts`

## Purpose
Defines view/grouping mode types, UI copy/tooltip configuration, defaults, and typed extension ↔ webview message contracts for the Bookmarks workspace.

## Exports
- `BookmarksViewMode = 'hidden' | 'split' | 'full'` — display mode of the Bookmarks pane.
- `BookmarksGroupBy = 'file' | 'none'` — grouping mode in the independent Full Bookmarks window.
- `BookmarksConfig` — configurable labels, placeholders, empty states, and tooltips for header, categories, search, filters, Trash recovery, cards, and bottom Code Preview pane.
- `BookmarksWebviewToExtensionMessage` — discriminated union:
  - `createCategory`, `setActiveCategory`, `deleteCategory`
  - `removeBookmark`, `clearBookmarks` (optional `categoryId`)
  - `restoreBookmark`, `restoreAllFromTrash`
  - `updateBookmarkNote`, `addBookmarkTag`, `removeBookmarkTag`, `moveBookmarkToCategory`
  - `addBookmarkToChat`, `addBookmarksToChat`
  - `openSelection`, `openFile`
- `BookmarksExtensionToWebviewMessage` — discriminated union:
  - `{ type: 'syncBookmarks'; bookmarks; trashedBookmarks; categories; activeCategoryId }`
  - `{ type: 'updateBookmarksConfig'; config }`
- `DEFAULT_BOOKMARKS_CONFIG` — defaults populated from `UI_TEXT` (`src/constants.ts`).
