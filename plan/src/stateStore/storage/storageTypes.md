---
source: src/stateStore/storage/storageTypes.ts
runtime: extension-host
layer: shared-types
domain: state
tier: minimal
status: active
stability: public-api
summary: Extension-host TypeScript contracts for workspace storage modes, v2 conversation index/transcript envelopes, harness session bindings, usage stats, and staged attachments.
keywords: [storage-types, persistence, schema-v2, workspace-storage, attachments]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - StorageMode
  - ConversationTitleSource
  - PersistedHarnessSession
  - ConversationThreadMetadataV2
  - PersistedConversationIndexV2
  - PersistedConversationTranscriptV2
  - ConversationChangeKind
  - ConversationChangeEvent
  - PersistedWorkspaceDescriptor
  - WorkspaceStorageSnapshot
  - StorageUsageStats
  - AtomicWriteOptions
  - ReadJsonOptions
  - StagedImageAttachment
  - TextAttachmentExt
  - StagedTextAttachment
depends_on: []
type_depends_on:
  - src/stateStore/context/contextTypes.ts
  - src/stateStore/messageTypes.ts
used_by_count: 12
used_by:
  - src/harness/conversationHistoryTransfer.ts
  - src/harness/harnessSessionManager.ts
  - src/stateStore/conversationSearchIndex.ts
  - src/stateStore/conversationSerializer.ts
  - src/stateStore/conversationStore.ts
  - src/stateStore/storage/atomicFs.ts
  - src/stateStore/storage/index.ts
  - src/stateStore/storage/workspaceStorageService.ts
  - src/ui/sidePanel/context/attachmentStagingService.ts
  - src/ui/sidePanel/conversationMessageHandler.ts
doc_hash: c3f9a669c408
---

# `src/stateStore/storage/storageTypes.ts`

## Purpose
Defines the canonical host-side storage interfaces for `WorkspaceStorageService` and v2 conversation persistence (`StorageMode`, `PersistedWorkspaceDescriptor`, `PersistedConversationIndexV2`, `PersistedConversationTranscriptV2`, `PersistedHarnessSession`, `WorkspaceStorageSnapshot`, `StorageUsageStats`, `StagedImageAttachment`, `TextAttachmentExt`, and `StagedTextAttachment`).

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `StorageMode` | type | `src/stateStore/storage/workspaceStorageService.ts` |
| `ConversationTitleSource` | type | `src/stateStore/conversationSearchIndex.ts`, `src/stateStore/conversationSerializer.ts`, `src/stateStore/conversationStore.ts` |
| `PersistedHarnessSession` | interface | `src/harness/conversationHistoryTransfer.ts`, `src/harness/harnessSessionManager.ts`, `src/stateStore/conversationSerializer.ts`, `src/stateStore/conversationStore.ts` |
| `ConversationThreadMetadataV2` | interface | `src/stateStore/conversationSearchIndex.ts`, `src/stateStore/conversationSerializer.ts`, `src/stateStore/conversationStore.ts`, `src/ui/sidePanel/conversationMessageHandler.ts` |
| `PersistedConversationIndexV2` | interface | `src/stateStore/conversationSerializer.ts`, `src/stateStore/conversationStore.ts` |
| `PersistedConversationTranscriptV2` | interface | `src/stateStore/conversationSerializer.ts`, `src/stateStore/conversationStore.ts` |
| `ConversationChangeKind` | type | _local / re-exported_ |
| `ConversationChangeEvent` | interface | `src/stateStore/conversationSearchIndex.ts`, `src/stateStore/conversationStore.ts` |
| `PersistedWorkspaceDescriptor` | interface | `src/stateStore/storage/workspaceStorageService.ts` |
| `WorkspaceStorageSnapshot` | interface | `src/stateStore/conversationStore.ts`, `src/stateStore/storage/workspaceStorageService.ts` |
| `StorageUsageStats` | interface | `src/stateStore/storage/workspaceStorageService.ts` |
| `AtomicWriteOptions` | interface | `src/stateStore/conversationStore.ts`, `src/stateStore/storage/atomicFs.ts`, `src/stateStore/storage/workspaceStorageService.ts` |
| `ReadJsonOptions` | interface | `src/stateStore/conversationStore.ts`, `src/stateStore/storage/workspaceStorageService.ts` |
| `StagedImageAttachment` | interface | `src/stateStore/storage/workspaceStorageService.ts` |
| `TextAttachmentExt` | type | `src/stateStore/storage/workspaceStorageService.ts`, `src/ui/sidePanel/context/attachmentStagingService.ts` |
| `StagedTextAttachment` | interface | `src/stateStore/storage/workspaceStorageService.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **Internal type-only dependencies:**
  - `src/stateStore/context/contextTypes.ts` — `ImageContextMimeType`
  - `src/stateStore/messageTypes.ts` — `ChatMessage`
- **External type-only packages:** `vscode`
<!-- AUTO:DEPS:END -->
