# `src/ui/sidePanel/components/bookmarks/config.ts`

## Purpose
Defines the declarative configuration interface, webview ↔ extension message protocol, and default UI copy for the `bookmarks` side panel component.

## Exports
- `BookmarksViewMode = 'hidden' | 'split' | 'full'` — display mode of the side panel Bookmarks view (`hidden`, half-height `split` above the prompt window, or `full` window).
- `BookmarksConfig` — `{ title, clearAllLabel, clearAllTooltip, emptyStateText, addToChatLabel, addToChatTooltip, removeTooltip }`
- `BookmarksWebviewToExtensionMessage`:
  - `{ type: 'removeBookmark'; bookmarkId: string }`
  - `{ type: 'clearBookmarks' }`
  - `{ type: 'addBookmarkToChat'; bookmarkId: string }`
  - `{ type: 'openSelection'; fileName: string; startLine: number; endLine: number }`
- `BookmarksExtensionToWebviewMessage`:
  - `{ type: 'syncBookmarks'; bookmarks: readonly BookmarkItem[] }`
  - `{ type: 'updateBookmarksConfig'; config: BookmarksConfig }`
- `DEFAULT_BOOKMARKS_CONFIG: BookmarksConfig` — sourced from `UI_TEXT` in `src/constants.ts` (`BOOKMARKS_TITLE`, `BOOKMARKS_CLEAR_ALL`, `BOOKMARKS_CLEAR_ALL_TOOLTIP`, `BOOKMARKS_EMPTY`, `BOOKMARK_ADD_TO_CHAT_LABEL`, `BOOKMARK_ADD_TO_CHAT_TOOLTIP`, `BOOKMARK_REMOVE_TOOLTIP`).
