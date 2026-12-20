---
source: src/stateStore/storage/index.ts
runtime: extension-host
layer: service
domain: state
tier: minimal
status: active
stability: public-api
summary: Public barrel export for Zolari's workspace-scoped storage foundation (WorkspaceStorageService, atomicFs, PathLockManager, pathSecurity, and storageTypes).
keywords: [barrel, workspace-storage, exports]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - computeDirectorySizeBytes
  - deleteDirectoryIfExists
  - deleteFileIfExists
  - ensurePrivateDirectory
  - quarantineCorruptFile
  - readJsonSafe
  - withAdvisoryFileLock
  - writeFileAtomic
  - AdvisoryLockOptions
  - ReadJsonSafeOptions
  - PathLockManager
  - assertPathInsideRoot
  - assertUriInsideRoot
  - computeWorkspaceRootsHash
  - detectRasterImageMime
  - isSensitivePath
  - isValidConversationId
  - normalizeWorkspaceRootForHash
  - validateAttachmentFilename
  - validateConversationId
  - UriLike
  - AtomicWriteOptions
  - ConversationChangeEvent
  - ConversationChangeKind
  - ConversationThreadMetadataV2
  - ConversationTitleSource
  - PersistedConversationIndexV2
  - PersistedConversationTranscriptV2
  - PersistedHarnessSession
  - PersistedWorkspaceDescriptor
  - ReadJsonOptions
  - StagedImageAttachment
  - StagedTextAttachment
  - StorageMode
  - StorageUsageStats
  - TextAttachmentExt
  - WorkspaceStorageSnapshot
  - WorkspaceStorageService
depends_on:
  - src/stateStore/storage/atomicFs.ts
  - src/stateStore/storage/pathLockManager.ts
  - src/stateStore/storage/pathSecurity.ts
  - src/stateStore/storage/workspaceStorageService.ts
type_depends_on:
  - src/stateStore/storage/storageTypes.ts
used_by_count: 8
used_by:
  - src/extension.ts
  - src/harness/harnessRegistry.ts
  - src/ui/sidePanel/context/attachmentStagingService.ts
  - src/ui/sidePanel/context/contextMessageHandler.ts
  - src/ui/sidePanel/conversationMessageHandler.ts
  - src/ui/sidePanel/harnessMessageHandler.ts
  - src/ui/sidePanel/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 6e120d22764f
---

# `src/stateStore/storage/index.ts`

## Purpose
Re-exports the public API of the `src/stateStore/storage/` package.

## Public Contract & References
<!-- AUTO:REFS:START -->
**Re-exports:**
- From `src/stateStore/storage/atomicFs.ts`: `computeDirectorySizeBytes`, `deleteDirectoryIfExists`, `deleteFileIfExists`, `ensurePrivateDirectory`, `quarantineCorruptFile`, `readJsonSafe`, `withAdvisoryFileLock`, `writeFileAtomic`, `AdvisoryLockOptions`, `ReadJsonSafeOptions`
- From `src/stateStore/storage/pathLockManager.ts`: `PathLockManager`
- From `src/stateStore/storage/pathSecurity.ts`: `assertPathInsideRoot`, `assertUriInsideRoot`, `computeWorkspaceRootsHash`, `detectRasterImageMime`, `isSensitivePath`, `isValidConversationId`, `normalizeWorkspaceRootForHash`, `validateAttachmentFilename`, `validateConversationId`, `UriLike`
- From `src/stateStore/storage/storageTypes.ts` *(type-only)*: `AtomicWriteOptions`, `ConversationChangeEvent`, `ConversationChangeKind`, `ConversationThreadMetadataV2`, `ConversationTitleSource`, `PersistedConversationIndexV2`, `PersistedConversationTranscriptV2`, `PersistedHarnessSession`, `PersistedWorkspaceDescriptor`, `ReadJsonOptions`, `StagedImageAttachment`, `StagedTextAttachment`, `StorageMode`, `StorageUsageStats`, `TextAttachmentExt`, `WorkspaceStorageSnapshot`
- From `src/stateStore/storage/workspaceStorageService.ts`: `WorkspaceStorageService`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/stateStore/storage/atomicFs.ts` — `AdvisoryLockOptions`, `computeDirectorySizeBytes`, `deleteDirectoryIfExists`, `deleteFileIfExists`, `ensurePrivateDirectory`, `quarantineCorruptFile`, `readJsonSafe`, `ReadJsonSafeOptions` *(+2 more)*
  - `src/stateStore/storage/pathLockManager.ts` — `PathLockManager`
  - `src/stateStore/storage/pathSecurity.ts` — `assertPathInsideRoot`, `assertUriInsideRoot`, `computeWorkspaceRootsHash`, `detectRasterImageMime`, `isSensitivePath`, `isValidConversationId`, `normalizeWorkspaceRootForHash`, `UriLike` *(+2 more)*
  - `src/stateStore/storage/workspaceStorageService.ts` — `WorkspaceStorageService`
- **Internal type-only dependencies:**
  - `src/stateStore/storage/storageTypes.ts` — `AtomicWriteOptions`, `ConversationChangeEvent`, `ConversationChangeKind`, `ConversationThreadMetadataV2`, `ConversationTitleSource`, `PersistedConversationIndexV2`, `PersistedConversationTranscriptV2`, `PersistedHarnessSession` *(+8 more)*
<!-- AUTO:DEPS:END -->
