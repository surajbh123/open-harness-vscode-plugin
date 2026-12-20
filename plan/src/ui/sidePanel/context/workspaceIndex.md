---
source: src/ui/sidePanel/context/workspaceIndex.ts
runtime: extension-host
layer: service
domain: context
tier: standard
status: active
stability: public-api
summary: Maintains a lazily built, watcher-invalidated in-memory index of workspace files and ancestor folders with recursive file counts.
keywords: [workspace-index, context, file-watcher, find-files, multi-root, autocomplete-cache]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - IndexedFileEntry
  - IndexedFolderEntry
  - WorkspaceIndexSnapshot
  - toWorkspaceRelativePath
  - WorkspaceIndex
depends_on:
  - src/constants.ts
  - src/stateStore/context/index.ts
  - src/utils/logger/logger.ts
used_by_count: 6
used_by:
  - src/ui/sidePanel/context/attachmentStagingService.ts
  - src/ui/sidePanel/context/contextMessageHandler.ts
  - src/ui/sidePanel/context/contextSearchService.ts
  - src/ui/sidePanel/context/index.ts
  - src/ui/sidePanel/context/metadataResolver.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: cdb2dc14112d
---

# `src/ui/sidePanel/context/workspaceIndex.ts`

## Purpose
Maintains an in-memory cache of workspace files and unique ancestor folders (with recursive file counts) that invalidates automatically on file creation, deletion, or workspace folder changes to power fast `@` and `@F:` mention picker queries.
- **Out of scope:** Search scoring and candidate ranking (`src/ui/sidePanel/context/contextSearchService.ts`), file line counting and binary checks (`src/ui/sidePanel/context/metadataResolver.ts`), and webview messaging (`src/ui/sidePanel/context/contextMessageHandler.ts`).

## Data Flow
`FS create/delete or workspace folder change` --> `WorkspaceIndex.invalidate()` --> (next query) `WorkspaceIndex.getSnapshot()` --> `vscode.workspace.findFiles()` --> `WorkspaceIndexSnapshot` (`files`, `folders`, `folderFileCounts`)

## Public Contract & References
### Behaviour & Side Effects
- `toWorkspaceRelativePath(fsPath)`: Converts an absolute filesystem path to a POSIX-slashed workspace-relative path; prefixes the workspace folder name when multiple workspace roots are open, or falls back to a POSIX-normalized `fsPath` when no workspace is open.
- `WorkspaceIndex.constructor()`: Registers a `vscode.workspace.createFileSystemWatcher('**/*')` (`onDidCreate`, `onDidDelete`) and `vscode.workspace.onDidChangeWorkspaceFolders` listener that invalidate the cached snapshot.
- `WorkspaceIndex.getSnapshot()`: Lazily scans workspace files on first request or after invalidation, coalescing concurrent callers onto a single `pendingBuild` promise.
- `WorkspaceIndex.getFolderFileCount(folderPath)`: Resolves and normalizes `folderPath` (POSIX slashes, lowercase) and returns the recursive file count from the snapshot's `folderFileCounts` map (defaulting to `0`).
- `WorkspaceIndex.dispose()`: Disposes the file system watcher and all registered workspace event listeners.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `IndexedFileEntry` | interface | _local / re-exported_ |
| `IndexedFolderEntry` | interface | _local / re-exported_ |
| `WorkspaceIndexSnapshot` | interface | _local / re-exported_ |
| `toWorkspaceRelativePath` | `(fsPath: string) -> string` | `src/ui/sidePanel/context/attachmentStagingService.ts` (`attachResourceUrisToContext()`, `openImagePickerAndAttach()`); `src/ui/sidePanel/context/contextMessageHandler.ts` (`handleOpenAddContextPicker()`); `src/ui/sidePanel/context/metadataResolver.ts` (`resolveContextAttachment()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.addLineChunksToContext()`, `ZolariSidePanelProvider.syncChatSelections()`) |
| `WorkspaceIndex` | class (implements `vscode.Disposable`) | `src/ui/sidePanel/context/attachmentStagingService.ts`; `src/ui/sidePanel/context/contextMessageHandler.ts`; `src/ui/sidePanel/context/contextSearchService.ts`; `src/ui/sidePanel/context/metadataResolver.ts` (`resolveContextAttachment()`, `resolveDroppedUri()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider`, `ZolariSidePanelProvider.constructor()`) |
| `.invalidate` | `() -> void` | _internal / unused_ |
| `.getSnapshot` | `() -> Promise<WorkspaceIndexSnapshot>` | `src/ui/sidePanel/context/contextMessageHandler.ts` (`handleOpenAddContextPicker()`); `src/ui/sidePanel/context/contextSearchService.ts` (`searchContext()`) |
| `.getFolderFileCount` | `(folderPath: string) -> Promise<number>` | `src/ui/sidePanel/context/metadataResolver.ts` (`resolveContextAttachment()`) |
| `.dispose` | `() -> void` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.dispose()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `LOG_SCOPES`
  - `src/stateStore/context/index.ts` — `getFileBaseName`
  - `src/utils/logger/logger.ts` — `logger`
- **External packages:** `path`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.workspace.workspaceFolders`, `vscode.workspace.asRelativePath`, `vscode.workspace.getWorkspaceFolder`, `vscode.workspace.findFiles`, `vscode.workspace.createFileSystemWatcher`, `vscode.workspace.onDidChangeWorkspaceFolders`.
- **State & Storage:** In-memory only (`snapshot` cache and `pendingBuild` promise).
- **Lifecycle & Disposables:** Implements `vscode.Disposable`; owns a `FileSystemWatcher` and three event listener subscriptions that must be disposed by the owner (`ZolariSidePanelProvider` / extension subscriptions).

## Error Handling
- **Throws:** Never throws from `buildSnapshot()`; catches errors and returns an empty `WorkspaceIndexSnapshot`.
- **Surfaces to user:** Silent (returns empty results rather than interrupting typing).
- **Logging:** Logs scan failures via `logger.error(LOG_SCOPES.WORKSPACE_CONTEXT, 'Failed to build workspace index', error)`. Failed scans are not cached in `this.snapshot`, allowing subsequent calls to retry.

## Performance & Async Behaviour
- Lazy indexing: Constructor creates watchers only; `findFiles` does not run until the first `getSnapshot()` or `getFolderFileCount()` call.
- Concurrent build coalescing: Multiple simultaneous `getSnapshot()` calls share one `pendingBuild` promise, cleared in `.finally()`.
- Scan cap & exclusions: `findFiles('**/*', DEFAULT_EXCLUDE_GLOB, 5000)` caps indexed files at `MAX_INDEXED_FILES = 5000` and excludes `node_modules`, `.git`, `dist`, `out`, `build`, `.next`, `.nuxt`, `coverage`, and `.vscode-test`.
- Precomputes `lowerRelativePath` and `lowerDisplayName` on every indexed entry to avoid repeated lowercasing during `@` keystrokes.

## Invariants & Gotchas
- **Path key normalization:** `folderFileCounts` and internal `folderMap` keys use `path.resolve(p).replace(/\\/g, '/').toLowerCase()` so Windows drive casing and backslashes match consistently.
- **Empty folders omitted:** Workspace roots are seeded with `fileCount: 0`, then filtered by `folder.fileCount > 0` before sorting by `depth` ascending and `relativePath` ascending.
- **File sorting:** `snapshot.files` is sorted lexicographically by `relativePath`.
- **In-flight invalidation nuance:** Calling `invalidate()` clears `this.snapshot` immediately, but does not cancel an already-running `pendingBuild`; when that build resolves, it stores its result in `this.snapshot`.
- **Watcher scope:** Only `onDidCreate` and `onDidDelete` invalidate the index (`onDidChange` is intentionally ignored because file edits do not alter the file/folder tree).

## Change Coupling
- **Code siblings:** Re-exported via `src/ui/sidePanel/context/index.ts`; consumed by `src/ui/sidePanel/context/contextSearchService.ts`, `src/ui/sidePanel/context/metadataResolver.ts`, and `src/ui/sidePanel/context/contextMessageHandler.ts`.
