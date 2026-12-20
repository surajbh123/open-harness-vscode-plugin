---
source: src/stateStore/storage/atomicFs.ts
runtime: extension-host
layer: util
domain: state
tier: standard
status: active
stability: public-api
summary: Windows-resilient atomic file writes with bounded rename retries, cross-process advisory lockfiles, safe JSON reads with .corrupt/ quarantine, and directory size/deletion helpers.
keywords: [atomic-write, windows-retry, advisory-lock, quarantine, filesystem]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - AdvisoryLockOptions
  - ReadJsonSafeOptions
  - ensurePrivateDirectory
  - writeFileAtomic
  - withAdvisoryFileLock
  - readJsonSafe
  - quarantineCorruptFile
  - deleteFileIfExists
  - deleteDirectoryIfExists
  - computeDirectorySizeBytes
depends_on: []
type_depends_on:
  - src/stateStore/storage/storageTypes.ts
used_by_count: 2
used_by:
  - src/stateStore/storage/index.ts
  - src/stateStore/storage/workspaceStorageService.ts
doc_hash: a7b7b7339195
---

# `src/stateStore/storage/atomicFs.ts`

## Purpose
Provides crash-safe, Windows-resilient filesystem primitives for workspace storage (`writeFileAtomic`, `withAdvisoryFileLock`, `readJsonSafe`, `quarantineCorruptFile`, `deleteFileIfExists`, `deleteDirectoryIfExists`, and `computeDirectorySizeBytes`).
- **Out of scope:** VS Code URI lifecycle and storage root selection (`src/stateStore/storage/workspaceStorageService.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `writeFileAtomic(targetFsPath, data, options)`: Writes a short sibling `.tmp` file (`<target>.<4hex>.tmp`, `0o600` on POSIX) and atomically renames it into place with bounded retry backoff on Windows `EPERM`/`EBUSY`/`EACCES`/`EMFILE` (5 retries normally; 2 quick retries when `shutdownMode: true`). Never falls back to a blind truncating `fs.writeFile` on the target path; always unlinks orphan `.tmp` in `finally`.
- `withAdvisoryFileLock(lockFilePath, task, options)`: Acquires an exclusive `'wx'` lockfile, reclaims stale locks older than `staleMs` (default 15 s), runs `task`, and unlinks the lockfile in `finally`.
- `readJsonSafe(filePath, options)`: Returns `undefined` on `ENOENT` and optionally quarantines syntactically invalid JSON into `<corruptDirPath>/<stem8>.<ts>.bak`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `AdvisoryLockOptions` | interface | _local / re-exported_ |
| `ReadJsonSafeOptions` | interface | _local / re-exported_ |
| `ensurePrivateDirectory` | `(dirPath: string) -> Promise<void>` | `src/stateStore/storage/workspaceStorageService.ts` (`WorkspaceStorageService.performInitialize()`, `WorkspaceStorageService.promoteStagedAttachments()`) |
| `writeFileAtomic` | `(targetFsPath: string, data: Uint8Array \| string, options?: AtomicWriteOptions) -> Promise<void>` | `src/stateStore/storage/workspaceStorageService.ts` (`WorkspaceStorageService.promoteStagedAttachments()`, `WorkspaceStorageService.stageImageAttachment()`, `WorkspaceStorageService.stageTextAttachment()`, `WorkspaceStorageService.writeJsonAtomic()`) |
| `withAdvisoryFileLock` | `(lockFilePath: string, task: () => Promise<T>, options?: AdvisoryLockOptions) -> Promise<T>` | `src/stateStore/storage/workspaceStorageService.ts` (`WorkspaceStorageService.withConversationsIndexLock()`) |
| `readJsonSafe` | `(filePath: string, options?: ReadJsonSafeOptions) -> Promise<T \| undefined>` | `src/stateStore/storage/workspaceStorageService.ts` (`WorkspaceStorageService.readJson()`) |
| `quarantineCorruptFile` | `(filePath: string, corruptDirPath: string) -> Promise<string \| undefined>` | _entry point / internal_ |
| `deleteFileIfExists` | `(filePath: string) -> Promise<void>` | `src/stateStore/storage/workspaceStorageService.ts` (`WorkspaceStorageService.deleteFileIfExists()`) |
| `deleteDirectoryIfExists` | `(dirPath: string) -> Promise<void>` | `src/stateStore/storage/workspaceStorageService.ts` (`WorkspaceStorageService.deleteDirectoryIfExists()`) |
| `computeDirectorySizeBytes` | `(dirPath: string) -> Promise<number>` | `src/stateStore/storage/workspaceStorageService.ts` (`WorkspaceStorageService.computeStorageUsage()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **Internal type-only dependencies:**
  - `src/stateStore/storage/storageTypes.ts` — `AtomicWriteOptions`
- **External packages:** `crypto`, `fs/promises`, `path`
<!-- AUTO:DEPS:END -->
