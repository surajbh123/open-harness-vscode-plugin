---
source: src/stateStore/conversationSearchIndex.ts
runtime: extension-host
layer: state
domain: state
tier: standard
status: active
stability: public-api
summary: Lazily built, incrementally maintained, 24 MB RAM-capped in-memory search index over workspace conversations with concurrent-delete protection.
keywords: [conversations, search, index, memory-cap, incremental, lazy-build]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - MAX_SEARCH_INDEX_BYTES
  - MAX_THREAD_INDEX_CHARS
  - IndexedMessageEntry
  - IndexedConversationDoc
  - SearchIndexConversationStore
  - ConversationSearchIndexOptions
  - ConversationSearchIndex
depends_on:
  - src/stateStore/conversationSerializer.ts
type_depends_on:
  - src/stateStore/conversationStore.ts
  - src/stateStore/messageTypes.ts
  - src/stateStore/storage/storageTypes.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/conversationSearchService.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 7548785f65f5
---

# `src/stateStore/conversationSearchIndex.ts`

## Purpose
Maintains a workspace-scoped, lazily built in-memory search index over `ConversationStore` metadata and transcripts while enforcing a strict 24 MB global RAM budget and staying free of `src/harness/` imports.
- **Out of scope:** Query scoring, snippet extraction, and UI rendering (`src/ui/sidePanel/conversationSearchService.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `ConversationSearchIndex`: Subscribes to `store.onDidChange` for O(1) incremental `upsertThread()` (reusing message bodies on `renamed`/`metadataUpdated`), `removeThread()`, and `invalidate()` on `reloaded`.
- `getDocuments()`: Triggers single-flight lazy cold build (`pendingBuild` deduplication) reading transcripts in batch-8 chunks with `setImmediate()` yields and `deletedDuringBuild` ghost-hit protection.
- Stores `lowerText` only (capped at `32,000` chars/thread and `8,000` chars/message), excluding `role: 'system'` switch dividers, `thoughts`, and raw tool blobs, and evicting oldest `updatedAt` message bodies when total estimated bytes exceed `MAX_SEARCH_INDEX_BYTES` (24 MB).
- Resolves harness display names via an injected `resolveHarnessDisplayName` callback so `src/stateStore/` never imports `src/harness/`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `MAX_SEARCH_INDEX_BYTES` | const | _local / re-exported_ |
| `MAX_THREAD_INDEX_CHARS` | const | _local / re-exported_ |
| `IndexedMessageEntry` | interface | `src/ui/sidePanel/conversationSearchService.ts` |
| `IndexedConversationDoc` | interface | `src/ui/sidePanel/conversationSearchService.ts` |
| `SearchIndexConversationStore` | interface | _local / re-exported_ |
| `ConversationSearchIndexOptions` | interface | _local / re-exported_ |
| `ConversationSearchIndex` | class (implements `vscode.Disposable`) | `src/ui/sidePanel/conversationSearchService.ts` (`ConversationSearchService`, `ConversationSearchService.constructor()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider`, `ZolariSidePanelProvider.constructor()`) |
| `.constructor` | `(store: ..., options?: ConversationSearchIndexOptions)` | *constructed via `ConversationSearchIndex`* |
| `.getDocuments` | `() -> Promise<readonly IndexedConversationDoc[]>` | `src/ui/sidePanel/conversationSearchService.ts` (`ConversationSearchService.search()`) |
| `.getEstimatedBodyBytes` | `() -> number` | _internal / unused_ |
| `.invalidate` | `() -> void` | _internal / unused_ |
| `.removeThread` | `(conversationId: string) -> void` | _internal / unused_ |
| `.upsertThread` | `(conversationId: string, metadataOnly?) -> Promise<void>` | _internal / unused_ |
| `.dispose` | `() -> void` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.dispose()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/stateStore/conversationSerializer.ts` — `isSubstantiveMessage`
- **Internal type-only dependencies:**
  - `src/stateStore/conversationStore.ts` — `ConversationStore`
  - `src/stateStore/messageTypes.ts` — `ChatMessage`
  - `src/stateStore/storage/storageTypes.ts` — `ConversationChangeEvent`, `ConversationThreadMetadataV2`, `ConversationTitleSource`
- **External type-only packages:** `vscode`
<!-- AUTO:DEPS:END -->

## Invariants & Gotchas
- Pure Node (zero runtime `vscode` imports) so it can be unit-tested directly under Mocha without a VS Code host.
