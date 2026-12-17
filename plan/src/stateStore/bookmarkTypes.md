# `src/stateStore/bookmarkTypes.ts`

## Purpose
Pure, browser-safe TypeScript interfaces for bookmarks, categories, Trash items, and atomic store snapshots. Kept free of `vscode` and Node-only imports so both extension host modules (`BookmarkStore`, `bookmarksMessageHandler`) and webview client scripts can import the exact same types.

## Exports
- `BookmarkCategory` — `{ id: string; name: string; createdAt: number; isDefault?: boolean }`.
- `BookmarkItem` — extends `SelectedLineChunk` (`src/stateStore/lineStore.ts`) with `{ absolutePath: string; relativePath: string; categoryId: string; tags: string[]; note: string; createdAt: number }`.
  - `absolutePath` — full filesystem path to the bookmarked file.
  - `relativePath` — workspace-relative POSIX path (prefixed with workspace folder name in multi-root workspaces; falls back to normalized path outside a workspace).
- `TrashedBookmarkItem` — extends `BookmarkItem` with `{ deletedAt: number }` for soft-deleted bookmarks in Trash.
- `BookmarkStoreSnapshot` — `{ bookmarks: readonly BookmarkItem[]; trashedBookmarks: readonly TrashedBookmarkItem[]; categories: readonly BookmarkCategory[]; activeCategoryId: string }`.
