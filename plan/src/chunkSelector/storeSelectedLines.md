---
source: src/chunkSelector/storeSelectedLines.ts
runtime: extension-host
layer: command
domain: chunk-selector
tier: standard
status: active
stability: public-api
summary: Extracts 1-based selected line chunks from the active editor and provides command handler factories for sending selections to Chat or Bookmarks.
keywords: [chunk-selector, text-editor, selections, line-chunks, uuid, bookmarks, chat]
manifest_refs:
  - contributes.commands: Zolari.addSelectionToChat, Zolari.addSelectionToBookmarks
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ADD_SELECTION_TO_CHAT_COMMAND
  - ADD_SELECTION_TO_BOOKMARKS_COMMAND
  - OnChunksAddedCallback
  - extractSelectedLineChunks
  - SelectionStore
  - SelectionStoreProvider
  - createSelectionActionHandler
  - createAddSelectionToChatHandler
  - createAddSelectionToBookmarksHandler
  - SelectionTarget
depends_on:
  - src/constants.ts
  - src/stateStore/bookmarkStore.ts
  - src/stateStore/lineStore.ts
  - src/utils/logger/logger.ts
used_by_count: 2
used_by:
  - src/chunkSelector/index.ts
  - src/ui/sidePanel/context/contextMessageHandler.ts
doc_hash: 774bd7689ca6
---

# `src/chunkSelector/storeSelectedLines.ts`

## Purpose
Extracts non-empty selections from the active VS Code text editor as 1-based `SelectedLineChunk` entries and builds the async command handlers for `Zolari.addSelectionToChat` and `Zolari.addSelectionToBookmarks`.
- **Out of scope:** VS Code command registration (`src/chunkSelector/index.ts`), persistence/storage internals (`src/stateStore/lineStore.ts`, `src/stateStore/bookmarkStore.ts`), and side panel UI rendering (`src/ui/sidePanel/sidePanelProvider.ts`).

## Data Flow
`Editor Context Menu (Zolari -> Add Selection)` --> `createSelectionActionHandler()` --> `extractSelectedLineChunks(activeTextEditor)` --> `LineStore.addChunks()` / `BookmarkStore.addBookmarks()` --> `await onChunksAdded(newChunks)` --> `vscode.window.showInformationMessage()`

## Public Contract & References
### Behaviour & Side Effects
- `extractSelectedLineChunks(editor)`: Pure extraction over `editor.selections` (filters out empty selections, converts 0-based lines to 1-based `startLine`/`endLine`, trims a trailing column-0 line on multi-line selections, assigns `crypto.randomUUID()`).
- `createSelectionActionHandler(target, store, onChunksAdded?)`: Reads `vscode.window.activeTextEditor`, appends chunks to `BookmarkStore` (`addBookmarks`) or `LineStore` (`addChunks`), awaits optional UI sync callback, logs via `logger`, and displays VS Code info/error notifications.
- `createAddSelectionToChatHandler` / `createAddSelectionToBookmarksHandler`: Typed convenience wrappers targeting `SELECTION_TARGETS.CHAT` and `SELECTION_TARGETS.BOOKMARKS`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ADD_SELECTION_TO_CHAT_COMMAND` | const | `src/chunkSelector/index.ts` |
| `ADD_SELECTION_TO_BOOKMARKS_COMMAND` | const | `src/chunkSelector/index.ts` |
| `OnChunksAddedCallback` | type | `src/chunkSelector/index.ts` |
| `extractSelectedLineChunks` | `(editor: vscode.TextEditor) -> SelectedLineChunk[]` | `src/ui/sidePanel/context/contextMessageHandler.ts` (`handleOpenAddContextPicker()`) |
| `SelectionStore` | type | _local / re-exported_ |
| `SelectionStoreProvider` | type | _local / re-exported_ |
| `createSelectionActionHandler` | `(target: SelectionTarget, store: SelectionStoreProvider, onChunksAdded?: OnChunksAddedCallback) -> () => Promise<void>` | _entry point / internal_ |
| `createAddSelectionToChatHandler` | `(lineStore: SelectionStoreProvider<LineStore>, onChunksAdded?: OnChunksAddedCallback) -> () => Promise<void>` | `src/chunkSelector/index.ts` (`registerChunkSelector()`) |
| `createAddSelectionToBookmarksHandler` | `(bookmarkStore: BookmarkStore, onChunksAdded?: OnChunksAddedCallback) -> () => Promise<void>` | `src/chunkSelector/index.ts` (`registerChunkSelector()`) |

**Re-exports:**
- From `src/constants.ts` *(type-only)*: `SelectionTarget`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `COMMANDS`, `LOG_SCOPES`, `SELECTION_TARGET_LABELS`, `SELECTION_TARGETS`, `SelectionTarget`
  - `src/stateStore/bookmarkStore.ts` — `BookmarkStore`
  - `src/stateStore/lineStore.ts` — `LineStore`, `SelectedLineChunk`
  - `src/utils/logger/logger.ts` — `logger`
- **External packages:** `crypto`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.window.activeTextEditor`, `vscode.window.showInformationMessage`, `vscode.window.showErrorMessage`; bound to `Zolari.addSelectionToChat` and `Zolari.addSelectionToBookmarks`.
- **State & Storage:** Mutates injected `LineStore` or `BookmarkStore` via `appendChunksToStore`.

## Error Handling
- **Throws:** Never throws out of returned command handlers (wrapped in `try/catch`).
- **Surfaces to user:** Shows info message when no lines are selected (`No lines selected to add to <target>.`), confirmation (`Added N line(s) to <target>.`), or `showErrorMessage` on unexpected failure.
- **Logging:** Dev `logger` under `LOG_SCOPES.CHUNK_SELECTOR` (`warn` when no active editor, `debug` on empty selection, `info` on success, `error` on exception).

## Invariants & Gotchas
- **Trailing column-0 trim:** When a multi-line selection ends at `character === 0` (`endLineIndex > startLineIndex`), `endLineIndex` is decremented by `1` so full-line selections do not accidentally capture the untouched line below.
- **1-based line numbers:** `SelectedLineChunk.startLine` and `endLine` are always 1-based (VS Code `Selection` lines are 0-based).
- **Multi-cursor ordering:** Preserves `editor.selections` order, emitting one `SelectedLineChunk` per non-empty selection.
- **Double guard on empty selection:** Context menu visibility is gated by `when: "editorHasSelection"` in `package.json`, and the handler re-checks `nonEmptySelections.length === 0` for Command Palette invocations.

## Change Coupling
- **Manifest (`package.json`):** `ADD_SELECTION_TO_CHAT_COMMAND`, `ADD_SELECTION_TO_BOOKMARKS_COMMAND`, and `editorHasSelection` menu `when` clause.
- **Code siblings:** `SelectedLineChunk` shape in `src/stateStore/lineStore.ts` and `BookmarkStore.addBookmarks` in `src/stateStore/bookmarkStore.ts`.
