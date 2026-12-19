---
source: src/chunkSelector/index.ts
runtime: extension-host
layer: command
domain: chunk-selector
tier: standard
status: active
stability: public-api
summary: Feature entry point registering editor selection commands for Chat and Bookmarks and re-exporting chunkSelector's public API.
keywords: [chunk-selector, editor-selection, commands, bookmarks, chat-context]
manifest_refs:
  - contributes.commands: Zolari.addSelectionToChat, Zolari.addSelectionToBookmarks
  - contributes.submenus: Zolari.selectionMenu
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ChunkSelectorOptions
  - ChunkSelectorStores
  - registerChunkSelector
  - BookmarkItem
  - BookmarkStore
  - LineStore
  - SelectedLineChunk
  - ADD_SELECTION_TO_BOOKMARKS_COMMAND
  - ADD_SELECTION_TO_CHAT_COMMAND
  - OnChunksAddedCallback
  - SelectionStore
  - SelectionStoreProvider
  - SelectionTarget
  - extractSelectedLineChunks
depends_on:
  - src/chunkSelector/storeSelectedLines.ts
  - src/stateStore/bookmarkStore.ts
  - src/stateStore/lineStore.ts
used_by_count: 1
used_by:
  - src/extension.ts
doc_hash: 1bace5ba81dc
---

# `src/chunkSelector/index.ts`

## Purpose
Wires the `chunkSelector` feature into VS Code by registering `Zolari.addSelectionToChat` and `Zolari.addSelectionToBookmarks` against injected (or default session-scoped) `LineStore` and `BookmarkStore` instances, keeping `src/extension.ts` minimal.
- **Out of scope:** Selection line-range extraction and command handler execution (`src/chunkSelector/storeSelectedLines.ts`) and side panel syncing (`src/ui/sidePanel/sidePanelProvider.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `registerChunkSelector(context, options?)`: Reuses provided `chatSelectionStore` / `bookmarkStore` or creates defaults, registers both VS Code commands via `vscode.commands.registerCommand`, pushes both disposables to `context.subscriptions`, and returns `{ chatSelectionStore, bookmarkStore }`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ChunkSelectorOptions` | interface | _local / re-exported_ |
| `ChunkSelectorStores` | interface | _local / re-exported_ |
| `registerChunkSelector` | `(context: vscode.ExtensionContext, options?: ChunkSelectorOptions) -> ChunkSelectorStores` | `src/extension.ts` (`activate()`) |

**Re-exports:**
- From `src/stateStore/bookmarkStore.ts`: `BookmarkItem`, `BookmarkStore`
- From `src/stateStore/lineStore.ts`: `LineStore`, `SelectedLineChunk`
- From `src/chunkSelector/storeSelectedLines.ts`: `ADD_SELECTION_TO_BOOKMARKS_COMMAND`, `ADD_SELECTION_TO_CHAT_COMMAND`, `OnChunksAddedCallback`, `SelectionStore`, `SelectionStoreProvider`, `SelectionTarget`, `extractSelectedLineChunks`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/chunkSelector/storeSelectedLines.ts` — `ADD_SELECTION_TO_BOOKMARKS_COMMAND`, `ADD_SELECTION_TO_CHAT_COMMAND`, `createAddSelectionToBookmarksHandler`, `createAddSelectionToChatHandler`, `extractSelectedLineChunks`, `OnChunksAddedCallback`, `SelectionStore`, `SelectionStoreProvider` *(+1 more)*
  - `src/stateStore/bookmarkStore.ts` — `BookmarkItem`, `BookmarkStore`
  - `src/stateStore/lineStore.ts` — `LineStore`, `SelectedLineChunk`
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** Registers `ADD_SELECTION_TO_CHAT_COMMAND` (`Zolari.addSelectionToChat`) and `ADD_SELECTION_TO_BOOKMARKS_COMMAND` (`Zolari.addSelectionToBookmarks`).
- **Lifecycle & Disposables:** Appends both command disposables to `context.subscriptions`.

## Invariants & Gotchas
- **Shared store injection:** Callers that render Chat or Bookmarks in the side panel (like `src/extension.ts`) must pass the shared `chatSelectionStore` and `bookmarkStore` instances; omitting them creates isolated fallback stores that will not sync to the UI.

## Change Coupling
- **Manifest (`package.json`):** Command IDs and `Zolari.selectionMenu` submenu entries must match `src/constants.ts`.
- **Code siblings:** Option/callback types come from `src/chunkSelector/storeSelectedLines.ts`; wired from `src/extension.ts`.
