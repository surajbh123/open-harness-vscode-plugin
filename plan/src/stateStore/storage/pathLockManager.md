---
source: src/stateStore/storage/pathLockManager.ts
runtime: extension-host
layer: util
domain: state
tier: standard
status: active
stability: internal
summary: Per-path FIFO async mutex manager serializing concurrent file writes and deletes for the same key while allowing independent files to proceed in parallel.
keywords: [mutex, concurrency, fifo-queue, storage, locking]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - PathLockManager
depends_on: []
used_by_count: 2
used_by:
  - src/stateStore/storage/index.ts
  - src/stateStore/storage/workspaceStorageService.ts
doc_hash: da6731e57040
---

# `src/stateStore/storage/pathLockManager.ts`

## Purpose
Serializes concurrent asynchronous operations targeting the same storage path key in FIFO order without blocking independent paths, and exposes `waitForAll()` for clean shutdown flushing.

## Public Contract & References
### Behaviour & Side Effects
- `PathLockManager.runExclusive(key, task)`: Chains `task` onto the promise tail for `key`, executes it exclusively, and cleans up the map entry once the tail settles.
- `PathLockManager.waitForAll()`: Awaits all active/queued locks until the queue map drains.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `PathLockManager` | class | `src/stateStore/storage/workspaceStorageService.ts` (`WorkspaceStorageService`) |
| `.runExclusive` | `(key: string, task: () => Promise<T>) -> Promise<T>` | `src/stateStore/storage/workspaceStorageService.ts` (`WorkspaceStorageService.deleteDirectoryIfExists()`, `WorkspaceStorageService.deleteFileIfExists()`, `WorkspaceStorageService.stageImageAttachment()`, `WorkspaceStorageService.stageTextAttachment()`, `WorkspaceStorageService.withConversationsIndexLock()`, `WorkspaceStorageService.writeJsonAtomic()`) |
| `.getActiveCount` | `() -> number` | _internal / unused_ |
| `.waitForAll` | `() -> Promise<void>` | `src/stateStore/storage/workspaceStorageService.ts` (`WorkspaceStorageService.flush()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- None.
<!-- AUTO:DEPS:END -->
