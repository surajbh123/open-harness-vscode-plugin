# `src/chunkSelector/index.ts`

## Purpose
Feature entry point for `chunkSelector`. Wires together the chat selection store (`LineStore`) and dedicated bookmark store (`BookmarkStore`) with VS Code command registration so `src/extension.ts` stays minimal.

## Responsibilities
- Export `ChunkSelectorOptions` (`chatSelectionStore?: LineStore`, `bookmarkStore?: BookmarkStore`, `onAddToChat?`, `onAddToBookmarks?`) and `ChunkSelectorStores` (`chatSelectionStore: LineStore`, `bookmarkStore: BookmarkStore`).
- Export `registerChunkSelector(context: vscode.ExtensionContext, options?: ChunkSelectorOptions): ChunkSelectorStores`, which:
  - Uses provided `LineStore` / `BookmarkStore` instances or creates session-scoped defaults (`new LineStore()` from `src/stateStore/lineStore.ts` and `new BookmarkStore()` from `src/stateStore/bookmarkStore.ts`).
  - Registers `ADD_SELECTION_TO_CHAT_COMMAND` (`Zolari.addSelectionToChat`) using `createAddSelectionToChatHandler(chatSelectionStore, options.onAddToChat)`.
  - Registers `ADD_SELECTION_TO_BOOKMARKS_COMMAND` (`Zolari.addSelectionToBookmarks`) using `createAddSelectionToBookmarksHandler(bookmarkStore, options.onAddToBookmarks)`.
  - Pushes both command disposables onto `context.subscriptions`.
  - Returns `{ chatSelectionStore, bookmarkStore }`.
- Re-export `BookmarkItem`, `BookmarkStore`, `LineStore`, `SelectedLineChunk`, `ADD_SELECTION_TO_CHAT_COMMAND`, `ADD_SELECTION_TO_BOOKMARKS_COMMAND`, `OnChunksAddedCallback`, `SelectionStore`, `SelectionTarget`, and `extractSelectedLineChunks` as the feature's public surface.
