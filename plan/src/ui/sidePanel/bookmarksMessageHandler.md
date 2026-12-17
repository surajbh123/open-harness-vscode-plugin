# `src/ui/sidePanel/bookmarksMessageHandler.ts`

## Purpose
Dedicated extension-host message handler for all Bookmarks webview actions, keeping `ZolariSidePanelProvider` lean while encapsulating category management, Trash recovery, note/tag edits, single/batch Chat attachment, and file opening.

## Exports
- `BookmarksMessageHandlerContext` — dependency interface (`bookmarkStore`, `chatSelectionStore`, `syncBookmarks`, `syncChatSelections`, `shouldFocusChatOnAdd`, `openFileInEditor`).
- `handleBookmarksWebviewMessage(message: BookmarksWebviewToExtensionMessage, ctx: BookmarksMessageHandlerContext): boolean` — handles:
  - `createCategory`, `setActiveCategory`, `deleteCategory`
  - `removeBookmark`, `clearBookmarks` (soft-delete to Trash, optionally scoped to `categoryId`)
  - `restoreBookmark`, `restoreAllFromTrash`
  - `updateBookmarkNote`, `addBookmarkTag`, `removeBookmarkTag`, `moveBookmarkToCategory`
  - `addBookmarkToChat`, `addBookmarksToChat` (clones bookmark(s) including optional `languageId` and trimmed `note` into `chatSelectionStore` and syncs Chat selections)
  - `openFile` (delegates to `ctx.openFileInEditor(fileName)`)
