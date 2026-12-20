---
source: src/stateStore/lineStore.ts
runtime: shared
layer: state
domain: state
tier: standard
status: active
stability: public-api
summary: Session-scoped in-memory store and data contract for captured 1-based editor line chunks.
keywords: [state-store, line-chunks, selections, in-memory, chat-context]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - SelectedLineChunk
  - LineStore
depends_on: []
used_by_count: 19
used_by:
  - src/chunkSelector/index.ts
  - src/chunkSelector/storeSelectedLines.ts
  - src/harness/mcp/zolariIdeMcpServer.ts
  - src/stateStore/bookmarkStore.ts
  - src/stateStore/bookmarkTypes.ts
  - src/stateStore/context/contextStore.ts
  - src/stateStore/conversationRuntimeRegistry.ts
  - src/stateStore/conversationSearchIndex.ts
  - src/stateStore/conversationSerializer.ts
  - src/stateStore/messageStore.ts
doc_hash: d5306e5e2857
---

# `src/stateStore/lineStore.ts`

## Purpose
Defines the `SelectedLineChunk` data contract and provides the session-scoped, in-memory `LineStore` that tracks editor line selections captured for Zolari Chat in insertion order.
- **Out of scope:** Extracting selections from `vscode.TextEditor` (`src/chunkSelector/storeSelectedLines.ts`), persisted bookmarks with categories/Trash (`src/stateStore/bookmarkStore.ts`), and unified multi-kind prompt context deduplication (`src/stateStore/context/contextStore.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `LineStore.addChunks(chunks)`: Appends `chunks` in insertion order onto the internal array and returns the updated total count (does not deduplicate or deep-clone incoming elements).
- `LineStore.removeChunk(chunkId)`: Removes the first chunk matching `chunk.id === chunkId` and returns `true` if removed or `false` if absent.
- `LineStore.getChunks()`: Returns a shallow copy (`[...this.storedChunks]`) so callers cannot mutate the backing array.
- `LineStore.clearChunks()`: Empties the backing array in place (`length = 0`).

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `SelectedLineChunk` | interface | `src/chunkSelector/storeSelectedLines.ts`, `src/stateStore/bookmarkStore.ts`, `src/stateStore/bookmarkTypes.ts`, `src/stateStore/context/contextStore.ts`, `src/stateStore/conversationSerializer.ts`, `src/stateStore/messageStore.ts`, `src/stateStore/messageTypes.ts`, `src/ui/sidePanel/bookmarksMessageHandler.ts`, *(+2 more)* |
| `LineStore` | class | `src/chunkSelector/index.ts` (`module`, `registerChunkSelector()`); `src/chunkSelector/storeSelectedLines.ts` (`createAddSelectionToChatHandler()`, `module`); `src/stateStore/conversationRuntimeRegistry.ts` (`ConversationRuntimeRegistry.getOrCreate()`, `module`); `src/ui/sidePanel/bookmarksMessageHandler.ts`; `src/ui/sidePanel/index.ts`; `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider`, `ZolariSidePanelProvider.constructor()`, `ZolariSidePanelProvider.getChatSelectionStore()`) |
| `.addChunks` | `(chunks: SelectedLineChunk[]) -> number` | `src/chunkSelector/storeSelectedLines.ts` (`appendChunksToStore()`); `src/ui/sidePanel/bookmarksMessageHandler.ts` (`handleBookmarksWebviewMessage()`) |
| `.removeChunk` | `(chunkId: string) -> boolean` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleWebviewMessage()`) |
| `.getChunks` | `() -> readonly SelectedLineChunk[]` | `src/stateStore/conversationRuntimeRegistry.ts` (`ConversationRuntimeRegistry.isEvictable()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleSendMessage()`, `ZolariSidePanelProvider.postChatSelectionsSync()`, `ZolariSidePanelProvider.syncChatSelections()`) |
| `.clearChunks` | `() -> void` | `src/stateStore/conversationRuntimeRegistry.ts` (`ConversationRuntimeRegistry.disposeRuntime()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleSendMessage()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- None.
<!-- AUTO:DEPS:END -->

- **State & Storage:** Purely in-memory for the active extension session; cleared on VS Code reload.

## Invariants & Gotchas
- **Runtime boundary:** Kept free of `vscode` and Node-only imports so shared type modules such as `src/stateStore/bookmarkTypes.ts` can safely import `SelectedLineChunk` for both extension host and webview bundles.
- **1-based line coordinates:** `startLine` and `endLine` are always 1-based inclusive line numbers; `id` is expected to be unique (typically `crypto.randomUUID()` from `extractSelectedLineChunks`).
- **Shallow read copies:** `getChunks()` copies the outer array only; callers must treat individual `SelectedLineChunk` objects and their `lines` arrays as read-only.

## Change Coupling
- **Code siblings:** Changing fields on `SelectedLineChunk` affects `src/stateStore/bookmarkTypes.ts` (`BookmarkItem extends SelectedLineChunk`), `src/chunkSelector/storeSelectedLines.ts`, `src/stateStore/context/contextStore.ts` (`addLineChunks` / `toLineChunks`), and `src/stateStore/messageStore.ts` (`attachedSelections`).
