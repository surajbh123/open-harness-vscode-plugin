# `src/chunkSelector/storeSelectedLines.ts`

## Purpose
Selection extraction and command handlers for `Zolari.addSelectionToChat` and `Zolari.addSelectionToBookmarks`, triggered from the **Zolari** submenu in the editor right-click context menu when lines are selected.

## Exports
- `ADD_SELECTION_TO_CHAT_COMMAND` — re-exported from `COMMANDS.ADD_SELECTION_TO_CHAT` (`'Zolari.addSelectionToChat'`, `src/constants.ts`, must match `package.json`).
- `ADD_SELECTION_TO_BOOKMARKS_COMMAND` — re-exported from `COMMANDS.ADD_SELECTION_TO_BOOKMARKS` (`'Zolari.addSelectionToBookmarks'`, `src/constants.ts`, must match `package.json`).
- `SelectionTarget` — re-exported union type from `src/constants.ts` (`'chat' | 'bookmarks'`).
- `SelectionStore = LineStore | BookmarkStore` — union type accepted by the shared selection action handler.
- `OnChunksAddedCallback = (chunks: SelectedLineChunk[]) => void | Promise<void>` — optional callback invoked after chunks are appended to the store.
- `extractSelectedLineChunks(editor: vscode.TextEditor): SelectedLineChunk[]` — extracts non-empty selections from an editor into 1-based `SelectedLineChunk` entries with unique UUIDs.
- `createSelectionActionHandler(target: SelectionTarget, store: SelectionStore, onChunksAdded?: OnChunksAddedCallback): () => Promise<void>` — shared factory returning the async command callback for either destination, dispatching to `store.addBookmarks(newChunks)` for `BookmarkStore` or `store.addChunks(newChunks)` for `LineStore`, and resolving the display label from `SELECTION_TARGET_LABELS[target]` (`src/constants.ts`).
- `createAddSelectionToChatHandler(lineStore: LineStore, onChunksAdded?: OnChunksAddedCallback): () => Promise<void>` — convenience wrapper for `target = SELECTION_TARGETS.CHAT` backed by `LineStore`.
- `createAddSelectionToBookmarksHandler(bookmarkStore: BookmarkStore, onChunksAdded?: OnChunksAddedCallback): () => Promise<void>` — convenience wrapper for `target = SELECTION_TARGETS.BOOKMARKS` backed by `BookmarkStore`.

## Behavior
1. Get the active editor via `vscode.window.activeTextEditor`. If none exists, log a warning via `logger.warn` and exit early.
2. Extract non-empty selections via `extractSelectedLineChunks(editor)`:
   - Determine `startLineIndex = selection.start.line` and `endLineIndex = selection.end.line`.
   - If the selection spans multiple lines and `selection.end.character === 0`, decrement `endLineIndex` by 1 to avoid capturing an unintended trailing line.
   - Read each line from `startLineIndex` through `endLineIndex` using `editor.document.lineAt(lineNumber).text`.
   - Build a `SelectedLineChunk` object with `id: crypto.randomUUID()`, `fileName`, 1-based `startLine`/`endLine`, `lines`, and `languageId: document.languageId`.
3. If no non-empty selections exist, show `No lines selected to add to chat.` or `No lines selected to add to bookmarks.` and return.
4. Append the chunk(s) to the target `LineStore` (`src/stateStore/lineStore.ts`) or `BookmarkStore` (`src/stateStore/bookmarkStore.ts`) via internal helper `appendChunksToStore` and await `onChunksAdded(newChunks)` if provided (e.g., to reveal the Zolari side panel and sync Chat chips or Bookmarks).
5. Log the operation via `logger.info(LOG_SCOPES.CHUNK_SELECTOR, ...)` and wrap execution in `try/catch` to trace unexpected errors via `logger.error(LOG_SCOPES.CHUNK_SELECTOR, ...)`.
6. Show confirmation feedback (`Added N line(s) to chat.` / `Added N line(s) to bookmarks.`) or an error message on failure.

## Edge Cases
- Multiple cursors / multi-selection: creates a `SelectedLineChunk` for each non-empty selection in order.
- Single-line partial selection: captures that full line with `startLine === endLine`.
- Empty selection: guarded by `when: "editorHasSelection"` on the `Zolari.selectionMenu` submenu in `package.json` and double-checked in code.
