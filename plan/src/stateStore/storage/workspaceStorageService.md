---
source: src/stateStore/storage/workspaceStorageService.ts
runtime: extension-host
layer: service
domain: state
tier: full
status: active
stability: public-api
summary: Authoritative workspace-scoped storage service synchronously resolving workspace/ephemeral-window/memory-only roots, managing atomic JSON I/O, advisory index locks, and attachments/.
keywords: [workspace-storage, persistence, ephemeral-window, attachments, local-resource-roots, advisory-lock]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - WorkspaceStorageService
depends_on:
  - src/constants.ts
  - src/stateStore/storage/atomicFs.ts
  - src/stateStore/storage/pathLockManager.ts
  - src/stateStore/storage/pathSecurity.ts
  - src/utils/logger/logger.ts
type_depends_on:
  - src/stateStore/context/contextTypes.ts
  - src/stateStore/storage/storageTypes.ts
used_by_count: 8
used_by:
  - src/extension.ts
  - src/harness/harnessRegistry.ts
  - src/stateStore/storage/index.ts
  - src/ui/sidePanel/context/attachmentStagingService.ts
  - src/ui/sidePanel/context/contextMessageHandler.ts
  - src/ui/sidePanel/harnessMessageHandler.ts
  - src/ui/sidePanel/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 72b85956a63a
---

# `src/stateStore/storage/workspaceStorageService.ts`

## Purpose
Owns Zolari's workspace-scoped disk storage root, isolating single-folder, multi-root, remote, and empty/no-folder windows while degrading safely to `'memory-only'` when storage is unwritable. Exposes least-privilege `attachments/` URI resolution for webview `localResourceRoots`, per-path serialized atomic JSON I/O, cross-process `conversations/.index.lock` locking, and image attachment staging/promotion.
- **Out of scope:** Conversation thread state and migration (`src/stateStore/conversationStore.ts`) and UI banner rendering (`src/ui/sidePanel/components/promptInput/*`).

## Data Flow
`activate(context)` --> `new WorkspaceStorageService(context)` [synchronous `storageRootUri` + `attachmentsRootUri` resolution] --> `ZolariSidePanelProvider` (`localResourceRoots: [extensionUri, attachmentsRootUri]`) + non-blocking `initialize()` [creates `conversations/`, `attachments/_staging/`, writes `workspace.json`] --> `deactivate()` --> `flush({ shutdownMode: true })`

## Public Contract & References
### Behaviour & Side Effects
- `WorkspaceStorageService.constructor(context)`: Synchronously resolves `storageMode` (`'workspace'` via `context.storageUri`, `'ephemeral-window'` via `<globalStorageUri>/no-ws/<16hex>`, or `'memory-only'`), computes `attachmentsRootUri`, and subscribes to `onDidChangeWorkspaceFolders` and `onDidGrantWorkspaceTrust`.
- `WorkspaceStorageService.initialize()`: Single-flight async initialization persisting any newly minted `ephemeralWindowId`, creating subdirectories (`0o700` on POSIX), and writing `workspace.json`; degrades cleanly to `'memory-only'` on unwritable storage errors.
- `WorkspaceStorageService.stageImageAttachment(buffer, declaredMimeType)`: Enforces the 15 MiB size limit and raster magic-byte verification before writing `<storageRoot>/attachments/_staging/<sha16>.<ext>`.
- `WorkspaceStorageService.stageTextAttachment(content, ext?)`: Enforces the 5 MiB `COMPOSER_LIMITS.MAX_PASTED_TEXT_BYTES` limit and stages UTF-8 pasted text into `<storageRoot>/attachments/_staging/paste-<8hex>.<ext>` (`txt` | `json` | `md`), returning `StagedTextAttachment`.
- `WorkspaceStorageService.promoteStagedAttachments(conversationId, refs)`: Copies staged `image` and pasted `file` attachments (`attachmentRelPath` starting with `_staging/`) into `attachments/<conversationId>/` with strict ID and containment checks.
- `WorkspaceStorageService.resolveAttachmentWebviewUri(webview, ref)`: Resolves `webview.asWebviewUri(...)` strictly for validated `attachmentRelPath` entries contained inside `attachmentsRootUri` (never arbitrary `ref.path`).
- `WorkspaceStorageService.withConversationsIndexLock(task)`: Acquires both the in-process per-path mutex (keyed on `conversations/.index.lock`, distinct from `index.json` so `writeJsonAtomic(indexUri, ...)` inside `task` cannot self-deadlock) and the cross-process `conversations/.index.lock` advisory lockfile.
- `WorkspaceStorageService.flush(options)`: Awaits all tracked in-flight operations and path locks.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `WorkspaceStorageService` | class (implements `vscode.Disposable`) | `src/extension.ts` (`activate()`, `module`); `src/harness/harnessRegistry.ts` (`HarnessRegistry`, `HarnessRegistry.constructor()`); `src/ui/sidePanel/context/attachmentStagingService.ts`; `src/ui/sidePanel/context/contextMessageHandler.ts`; `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.hydrateContextRefsForWebview()`, `module`); `src/ui/sidePanel/index.ts`; *(+1 more files)* |
| `.constructor` | `(context: vscode.ExtensionContext)` | *constructed via `WorkspaceStorageService`* |
| `.onDidChangeState` | `readonly vscode.Event<WorkspaceStorageSnapshot>` | `src/ui/sidePanel/sidePanelProvider.ts` |
| `.initialize` | `() -> Promise<WorkspaceStorageSnapshot>` | `src/extension.ts` (`activate()`) |
| `.getSnapshot` | `() -> WorkspaceStorageSnapshot` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.postWorkspaceStorageState()`) |
| `.getStorageRootUri` | `() -> vscode.Uri \| undefined` | `src/harness/harnessRegistry.ts` (`HarnessRegistry.instantiateAdapter()`) |
| `.getConversationsDirUri` | `() -> vscode.Uri \| undefined` | _internal / unused_ |
| `.getConversationsIndexUri` | `() -> vscode.Uri \| undefined` | _internal / unused_ |
| `.getConversationsIndexLockUri` | `() -> vscode.Uri \| undefined` | _internal / unused_ |
| `.getCorruptDirUri` | `() -> vscode.Uri \| undefined` | _internal / unused_ |
| `.getTranscriptUri` | `(conversationId: string) -> vscode.Uri \| undefined` | _internal / unused_ |
| `.getAttachmentsRootUri` | `() -> vscode.Uri \| undefined` | `src/ui/sidePanel/context/attachmentStagingService.ts` (`attachPastedTextAsFile()`, `stageAndAttachImageBuffer()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.hydrateContextRefsForWebview()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.resolveWebviewView()`) |
| `.getStagingAttachmentsDirUri` | `() -> vscode.Uri \| undefined` | _internal / unused_ |
| `.getConversationAttachmentsDirUri` | `(conversationId: string) -> vscode.Uri \| undefined` | _internal / unused_ |
| `.getHandoffsDirUri` | `() -> vscode.Uri \| undefined` | _internal / unused_ |
| `.readJson` | `(uri: vscode.Uri, options?: ReadJsonOptions) -> Promise<T \| undefined>` | _internal / unused_ |
| `.writeJsonAtomic` | `(uri: vscode.Uri, data: unknown, options?: AtomicWriteOptions & { pretty?: boolean }) -> Promise<void>` | _internal / unused_ |
| `.withConversationsIndexLock` | `(task: () => Promise<T>) -> Promise<T>` | _internal / unused_ |
| `.deleteFileIfExists` | `(uri: vscode.Uri) -> Promise<void>` | _internal / unused_ |
| `.deleteDirectoryIfExists` | `(uri: vscode.Uri) -> Promise<void>` | _internal / unused_ |
| `.stageImageAttachment` | `(buffer: Buffer, declaredMimeType?: ImageContextMimeType) -> Promise<StagedImageAttachment>` | `src/ui/sidePanel/context/attachmentStagingService.ts` (`stageAndAttachImageBuffer()`) |
| `.stageTextAttachment` | `(content: string, ext?: TextAttachmentExt) -> Promise<StagedTextAttachment>` | `src/ui/sidePanel/context/attachmentStagingService.ts` (`attachPastedTextAsFile()`) |
| `.promoteStagedAttachments` | `(conversationId: string, refs: readonly ContextReference[]) -> Promise<ContextReference[]>` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handlePromptSubmission()`) |
| `.resolveAttachmentWebviewUri` | `(webview: vscode.Webview, ref: ImageContextReference) -> string \| undefined` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.hydrateContextRefsForWebview()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.hydrateContextForWebview()`) |
| `.computeStorageUsage` | `() -> Promise<StorageUsageStats>` | _internal / unused_ |
| `.flush` | `(_options?: AtomicWriteOptions) -> Promise<void>` | `src/extension.ts` (`deactivate()`) |
| `.dispose` | `() -> void` | *implements `vscode.Disposable`* |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `COMPOSER_LIMITS`, `LOG_SCOPES`, `WORKSPACE_STORAGE`
  - `src/stateStore/storage/atomicFs.ts` — `computeDirectorySizeBytes`, `deleteDirectoryIfExists`, `deleteFileIfExists`, `ensurePrivateDirectory`, `readJsonSafe`, `withAdvisoryFileLock`, `writeFileAtomic`
  - `src/stateStore/storage/pathLockManager.ts` — `PathLockManager`
  - `src/stateStore/storage/pathSecurity.ts` — `assertUriInsideRoot`, `computeWorkspaceRootsHash`, `detectRasterImageMime`, `normalizeWorkspaceRootForHash`, `validateAttachmentFilename`, `validateConversationId`
  - `src/utils/logger/logger.ts` — `logger`
- **Internal type-only dependencies:**
  - `src/stateStore/context/contextTypes.ts` — `ContextReference`, `ImageContextMimeType`, `ImageContextReference`
  - `src/stateStore/storage/storageTypes.ts` — `AtomicWriteOptions`, `PersistedWorkspaceDescriptor`, `ReadJsonOptions`, `StagedImageAttachment`, `StagedTextAttachment`, `StorageMode`, `StorageUsageStats`, `TextAttachmentExt` *(+1 more)*
- **External packages:** `crypto`, `fs/promises`, `path`, `vscode`
<!-- AUTO:DEPS:END -->

## Security
- **Containment:** Every path getter and attachment operation validates IDs/filenames and calls `assertUriInsideRoot()`.
- **Least-privilege webview root:** Exposes only `attachmentsRootUri` (never `storageRootUri`, transcripts, or logs) for `localResourceRoots`.
