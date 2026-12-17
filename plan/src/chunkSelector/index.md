# `src/chunkSelector/index.ts`

## Purpose
Feature entry point for `chunkSelector`. Wires together the chat selection and bookmark line stores with VS Code command registration so `src/extension.ts` stays minimal.

## Responsibilities
- Export `ChunkSelectorOptions` (`chatSelectionStore?`, `bookmarkStore?`, `onAddToChat?`, `onAddToBookmarks?`) and `ChunkSelectorStores` (`chatSelectionStore`, `bookmarkStore`).
- Export `registerChunkSelector(context: vscode.ExtensionContext, options?: ChunkSelectorOptions): ChunkSelectorStores`, which:
  - Uses provided `LineStore` instances or creates session-scoped defaults for `chatSelectionStore` and `bookmarkStore` (`src/stateStore/lineStore.ts`).
  - Registers `ADD_SELECTION_TO_CHAT_COMMAND` (`Zolari.addSelectionToChat`) using `createAddSelectionToChatHandler(chatSelectionStore, options.onAddToChat)`.
  - Registers `ADD_SELECTION_TO_BOOKMARKS_COMMAND` (`Zolari.addSelectionToBookmarks`) using `createAddSelectionToBookmarksHandler(bookmarkStore, options.onAddToBookmarks)`.
  - Pushes both command disposables onto `context.subscriptions`.
  - Returns `{ chatSelectionStore, bookmarkStore }`.
- Re-export `LineStore`, `SelectedLineChunk`, `ADD_SELECTION_TO_CHAT_COMMAND`, `ADD_SELECTION_TO_BOOKMARKS_COMMAND`, `OnChunksAddedCallback`, `SelectionTarget`, and `extractSelectedLineChunks` as the feature's public surface.
