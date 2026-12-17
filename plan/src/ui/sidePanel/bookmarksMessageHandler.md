# `src/ui/sidePanel/bookmarksMessageHandler.ts`

## Purpose
Dedicated extension-host message handler for all Bookmarks webview actions, keeping `ZolariSidePanelProvider` lean while encapsulating category management, Trash recovery, note/tag edits, single/batch Chat attachment, and file opening.

## Exports
- `BookmarksMessageHandlerContext` — dependency interface (`bookmarkStore`, `chatSelectionStore`, `addLineChunksToContext?`, `syncBookmarks`, `syncChatSelections`, `shouldFocusChatOnAdd`, `openFileInEditor`).
- `handleBookmarksWebviewMessage(message: BookmarksWebviewToExtensionMessage, ctx: BookmarksMessageHandlerContext): boolean` — handles:
  - `createCategory`, `setActiveCategory`, `deleteCategory`
  - `removeBookmark`, `clearBookmarks` (soft-delete to Trash, optionally scoped to `categoryId`)
  - `restoreBookmark`, `restoreAllFromTrash`
  - `updateBookmarkNote`, `addBookmarkTag`, `removeBookmarkTag`, `moveBookmarkToCategory`
  - `addBookmarkToChat`, `addBookmarksToChat` (clones bookmark(s) including optional `languageId` and trimmed `note` into `chatSelectionStore` and routes into `addLineChunksToContext` when provided, otherwise falls back to `syncChatSelections`)
  - `openFile` (delegates to `ctx.openFileInEditor(fileName)`)
