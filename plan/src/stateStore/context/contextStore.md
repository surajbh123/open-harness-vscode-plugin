---
source: src/stateStore/context/contextStore.ts
runtime: extension-host
layer: state
domain: context
tier: standard
status: active
stability: public-api
summary: Session-scoped store for pending folder, file, line-range, and image prompt context with O(1) deduplication.
keywords: [context-store, attachments, deduplication, line-chunks, state]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - NewContextReference
  - ContextStore
depends_on:
  - src/constants.ts
  - src/stateStore/context/contextTypes.ts
  - src/utils/logger/logger.ts
type_depends_on:
  - src/stateStore/lineStore.ts
used_by_count: 9
used_by:
  - src/stateStore/context/index.ts
  - src/stateStore/conversationRuntimeRegistry.ts
  - src/ui/sidePanel/context/attachmentStagingService.ts
  - src/ui/sidePanel/context/contextMessageHandler.ts
  - src/ui/sidePanel/context/contextSearchService.ts
  - src/ui/sidePanel/context/metadataResolver.ts
  - src/ui/sidePanel/conversationMessageHandler.ts
  - src/ui/sidePanel/harnessMessageHandler.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: f667181c7b14
---

# `src/stateStore/context/contextStore.ts`

## Purpose
Holds the pending composer context references (`folder`, `file`, `lines`, and staged `image` attachments) in insertion order for the active session, enforcing O(1) canonical key deduplication and bridging legacy `SelectedLineChunk` entries.
- **Out of scope:** Context types and canonical deduplication key computation (`src/stateStore/context/contextTypes.ts`), persisted chat messages (`src/stateStore/messageStore.ts`), and workspace candidate discovery/file reading (`src/ui/sidePanel/context/contextSearchService.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `addItem(input, preferredId?)`: Computes `getContextDedupeKey(input)`; if already indexed in `dedupeIndex`, returns a defensive clone of the existing item without duplicating. Otherwise assigns `preferredId || crypto.randomUUID()`, defensively clones `lines` for `'lines'` items, records both `items` and `dedupeIndex`, logs via `logger.debug(LOG_SCOPES.CONTEXT_STORE, ...)`, and returns a cloned copy.
- `addItems(inputs)`: Sequentially adds and deduplicates each entry via `addItem()`, returning the resulting cloned `ContextReference[]`.
- `addLineChunks(chunks, toRelativePath?)`: Converts legacy `SelectedLineChunk[]` into `'lines'` context references (computing `displayName` via `getFileBaseName`, `relativePath` via optional `toRelativePath` fallback to `displayName`, `lineCount = Math.max(1, endLine - startLine + 1)`, and `snippetPreview` via `extractSnippetPreview`), passing `chunk.id` as `preferredId`.
- `removeItem(itemId)`: Splices the matching item from `items`, removes its canonical key from `dedupeIndex`, and returns `true` if removed.
- `getItem(itemId)` / `getItems()`: Return defensive clones (`lines` array copied for `'lines'` entries) so callers cannot mutate internal store state.
- `hasKey(key)`: Performs an O(1) lookup against `dedupeIndex` for a canonical key produced by `getContextDedupeKey()`.
- `clearItems()`: Empties both `items` and `dedupeIndex` and returns the number of cleared entries.
- `toLineChunks()`: Projects all currently attached `'lines'` items back into cloned legacy `SelectedLineChunk[]` objects.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `NewContextReference` | type | `src/ui/sidePanel/context/metadataResolver.ts` |
| `ContextStore` | class | `src/stateStore/conversationRuntimeRegistry.ts` (`ConversationRuntimeRegistry.getOrCreate()`, `module`); `src/ui/sidePanel/context/attachmentStagingService.ts`; `src/ui/sidePanel/context/contextMessageHandler.ts`; `src/ui/sidePanel/context/contextSearchService.ts`; `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider`, `ZolariSidePanelProvider.constructor()`, `ZolariSidePanelProvider.getContextStore()`) |
| `.addItem` | `(input: NewContextReference, preferredId?: string) -> ContextReference` | `src/ui/sidePanel/context/attachmentStagingService.ts` (`attachPastedTextAsFile()`, `attachResourceUrisToContext()`, `stageAndAttachImageBuffer()`); `src/ui/sidePanel/context/contextMessageHandler.ts` (`handleContextWebviewMessage()`, `handleOpenAddContextPicker()`) |
| `.addItems` | `(inputs: readonly NewContextReference[]) -> ContextReference[]` | _internal / unused_ |
| `.addLineChunks` | `(chunks: readonly SelectedLineChunk[], toRelativePath?: (absolutePath: string) => string) -> LinesContextReference[]` | `src/ui/sidePanel/context/contextMessageHandler.ts` (`handleOpenAddContextPicker()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.addLineChunksToContext()`, `ZolariSidePanelProvider.syncChatSelections()`) |
| `.removeItem` | `(itemId: string) -> boolean` | `src/ui/sidePanel/context/contextMessageHandler.ts` (`handleContextWebviewMessage()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleWebviewMessage()`) |
| `.getItem` | `(itemId: string) -> ContextReference \| undefined` | _internal / unused_ |
| `.getItems` | `() -> readonly ContextReference[]` | `src/stateStore/conversationRuntimeRegistry.ts` (`ConversationRuntimeRegistry.isEvictable()`); `src/ui/sidePanel/context/contextSearchService.ts` (`searchContext()`); `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.handleCreateConversation()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.activateConversation()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleSendMessage()`, `ZolariSidePanelProvider.postAttachedContextSync()`) |
| `.hasKey` | `(key: string) -> boolean` | `src/ui/sidePanel/context/contextSearchService.ts` (`searchContext()`) |
| `.clearItems` | `() -> number` | `src/stateStore/conversationRuntimeRegistry.ts` (`ConversationRuntimeRegistry.disposeRuntime()`); `src/ui/sidePanel/context/contextMessageHandler.ts` (`handleContextWebviewMessage()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleSendMessage()`) |
| `.toLineChunks` | `() -> SelectedLineChunk[]` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleSendMessage()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `LOG_SCOPES`
  - `src/stateStore/context/contextTypes.ts` — `ContextReference`, `extractSnippetPreview`, `FileContextReference`, `FolderContextReference`, `getContextDedupeKey`, `getFileBaseName`, `ImageContextReference`, `LinesContextReference`
  - `src/utils/logger/logger.ts` — `logger`
- **Internal type-only dependencies:**
  - `src/stateStore/lineStore.ts` — `SelectedLineChunk`
- **External packages:** `crypto`
<!-- AUTO:DEPS:END -->

- **State & Storage:** Purely in-memory for the active extension session; cleared when messages are sent or cleared by the user.

## Invariants & Gotchas
- **Index synchronization:** Every mutation (`addItem`, `removeItem`, `clearItems`) must keep `items` and `dedupeIndex` strictly in sync so `hasKey()` and duplicate detection remain accurate.
- **Preferred ID on duplicate:** When `addItem(input, preferredId)` hits an existing canonical key, the **existing** item (with its original `id`) is returned and `preferredId` is ignored.
- **Line-chunk projection filter:** `toLineChunks()` silently skips `folder`, `file`, and `image` entries and only converts `kind === 'lines'` items.
- **Extension-host only:** Imports Node `crypto` and `logger`, so it must never be imported into browser-bundled webview scripts.

## Change Coupling
- **Code siblings:** Relies on `getContextDedupeKey`, `getFileBaseName`, and `extractSnippetPreview` from `src/stateStore/context/contextTypes.ts`, `SelectedLineChunk` from `src/stateStore/lineStore.ts`, and `LOG_SCOPES.CONTEXT_STORE` from `src/constants.ts`; re-exported by `src/stateStore/context/index.ts`.
