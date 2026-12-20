---
source: src/stateStore/storage/pathSecurity.ts
runtime: extension-host
layer: util
domain: state
tier: standard
status: active
stability: public-api
summary: Pure-Node path security validators for conversation IDs, Windows reserved stems, attachment filenames, URI/path containment, workspace root hashing, raster magic bytes, and sensitive directories.
keywords: [path-traversal, security, windows-reserved, magic-bytes, workspace-hash]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - UriLike
  - isValidConversationId
  - validateConversationId
  - validateAttachmentFilename
  - assertPathInsideRoot
  - assertUriInsideRoot
  - normalizeWorkspaceRootForHash
  - computeWorkspaceRootsHash
  - detectRasterImageMime
  - isSensitivePath
depends_on: []
type_depends_on:
  - src/stateStore/context/contextTypes.ts
used_by_count: 7
used_by:
  - src/harness/adapters/acpHarnessAdapter.ts
  - src/harness/harnessSessionManager.ts
  - src/stateStore/conversationSerializer.ts
  - src/stateStore/conversationStore.ts
  - src/stateStore/storage/index.ts
  - src/stateStore/storage/workspaceStorageService.ts
  - src/ui/sidePanel/context/attachmentStagingService.ts
doc_hash: 29e916268632
---

# `src/stateStore/storage/pathSecurity.ts`

## Purpose
Provides defense-in-depth pure-Node path, ID, and binary payload validators used by `WorkspaceStorageService`, `contextMessageHandler`, and `AcpHarnessAdapter`.
- **Out of scope:** Filesystem I/O (`src/stateStore/storage/atomicFs.ts`) and VS Code lifecycle management (`src/stateStore/storage/workspaceStorageService.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `isValidConversationId(id)` / `validateConversationId(id)`: Enforces `/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/` and rejects Windows DOS device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, `LPT1`–`LPT9`).
- `validateAttachmentFilename(filename)`: Enforces `/^(?:[0-9a-f]{16}\.(?:png|jpg|webp|gif)|paste-[0-9a-f]{8}\.(?:txt|json|md))$/` for content-addressed raster images and auto-converted large pasted text files.
- `assertPathInsideRoot(rootFsPath, targetFsPath)` / `assertUriInsideRoot(rootUri, targetUri)`: Verifies scheme match and strict containment inside the root directory, throwing on `..` traversal or cross-drive escapes.
- `normalizeWorkspaceRootForHash(uri)` / `computeWorkspaceRootsHash(canonicalRoots)`: Produces a deterministic 16-hex SHA-256 fingerprint of sorted canonical workspace roots (or `'empty-window'` when empty).
- `detectRasterImageMime(buffer)`: Inspects leading magic bytes for PNG, JPEG, GIF87a/89a, and WebP, returning `undefined` for SVG/HTML/arbitrary payloads.
- `isSensitivePath(fsPath)`: Detects `.ssh`, `.aws`, and `.gnupg` path segments.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `UriLike` | interface | _local / re-exported_ |
| `isValidConversationId` | `(id: string) -> boolean` | `src/stateStore/conversationSerializer.ts` (`hydrateThreadMetadata()`, `parseConversationIndex()`); `src/stateStore/conversationStore.ts` (`ConversationStore.deleteThread()`, `ConversationStore.loadThreadMessagesFromDisk()`, `ConversationStore.runOrphanGc()`, `ConversationStore.scheduleThreadPersist()`) |
| `validateConversationId` | `(id: string) -> string` | `src/stateStore/storage/workspaceStorageService.ts` (`WorkspaceStorageService.getConversationAttachmentsDirUri()`, `WorkspaceStorageService.getTranscriptUri()`, `WorkspaceStorageService.promoteStagedAttachments()`, `WorkspaceStorageService.resolveAttachmentWebviewUri()`) |
| `validateAttachmentFilename` | `(filename: string) -> string` | `src/stateStore/storage/workspaceStorageService.ts` (`WorkspaceStorageService.promoteStagedAttachments()`, `WorkspaceStorageService.resolveAttachmentWebviewUri()`, `WorkspaceStorageService.stageImageAttachment()`, `WorkspaceStorageService.stageTextAttachment()`) |
| `assertPathInsideRoot` | `(rootFsPath: string, targetFsPath: string) -> string` | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter.assertReadableWorkspaceFile()`) |
| `assertUriInsideRoot` | `(rootUri: UriLike, targetUri: UriLike) -> void` | `src/stateStore/storage/workspaceStorageService.ts` (`WorkspaceStorageService.deleteDirectoryIfExists()`, `WorkspaceStorageService.deleteFileIfExists()`, `WorkspaceStorageService.getConversationAttachmentsDirUri()`, `WorkspaceStorageService.getConversationsDirUri()`, `WorkspaceStorageService.getConversationsIndexLockUri()`, `WorkspaceStorageService.getConversationsIndexUri()`, +10) |
| `normalizeWorkspaceRootForHash` | `(uri: UriLike) -> string` | `src/stateStore/storage/workspaceStorageService.ts` (`WorkspaceStorageService.readCurrentWorkspaceRoots()`) |
| `computeWorkspaceRootsHash` | `(canonicalRoots: readonly string[]) -> string` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`); `src/stateStore/storage/workspaceStorageService.ts` (`WorkspaceStorageService.readCurrentWorkspaceRoots()`) |
| `detectRasterImageMime` | `(buffer: Uint8Array) -> ImageContextMimeType \| undefined` | `src/stateStore/storage/workspaceStorageService.ts` (`WorkspaceStorageService.stageImageAttachment()`); `src/ui/sidePanel/context/attachmentStagingService.ts` (`attachResourceUrisToContext()`, `stageAndAttachImageBuffer()`) |
| `isSensitivePath` | `(fsPath: string) -> boolean` | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter.assertReadableWorkspaceFile()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **Internal type-only dependencies:**
  - `src/stateStore/context/contextTypes.ts` — `ImageContextMimeType`
- **External packages:** `crypto`, `path`
<!-- AUTO:DEPS:END -->
