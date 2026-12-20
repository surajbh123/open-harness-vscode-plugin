---
source: src/ui/sidePanel/context/attachmentStagingService.ts
runtime: extension-host
layer: service
domain: context
tier: standard
status: active
stability: public-api
summary: Extension-host service staging validated raster images, auto-converted large pasted text files, image picker selections, and dropped/Explorer resource URIs into ContextStore.
keywords: [attachment-staging, image-staging, large-paste, image-picker, drag-and-drop, context]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - AttachmentStagingDeps
  - stageAndAttachImageBuffer
  - attachBase64ImageData
  - openImagePickerAndAttach
  - attachPastedTextAsFile
  - attachResourceUrisToContext
depends_on:
  - src/constants.ts
  - src/stateStore/context/index.ts
  - src/stateStore/storage/index.ts
  - src/ui/sidePanel/context/metadataResolver.ts
  - src/ui/sidePanel/context/workspaceIndex.ts
  - src/utils/logger/logger.ts
type_depends_on:
  - src/ui/sidePanel/components/promptInput/config.ts
used_by_count: 3
used_by:
  - src/ui/sidePanel/context/contextMessageHandler.ts
  - src/ui/sidePanel/context/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 0f234491cedf
---

# `src/ui/sidePanel/context/attachmentStagingService.ts`

## Purpose
Encapsulates extension-host attachment ingestion and disk staging for Zolari's prompt context (raster images from clipboard/drop/picker, large pasted text blocks auto-converted into random-named files, and dropped/Explorer-selected resource URIs), keeping `contextMessageHandler.ts` focused on webview message routing and QuickPick orchestration.
- **Out of scope:** Webview message dispatch and QuickPick menus (`./contextMessageHandler.ts`), low-level disk storage primitives (`src/stateStore/storage/workspaceStorageService.ts`), and webview clipboard/drop capture (`src/ui/sidePanel/components/promptInput/client/contextTray/attachmentIngestor.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `stageAndAttachImageBuffer(buffer, displayName, deps, options?)`: Enforces the 15 MiB `MAX_ATTACHMENT_BYTES` limit and raster magic-byte verification (`detectRasterImageMime()`), stages into workspace-scoped `attachments/_staging/<sha16>.<ext>` via `workspaceStorageService.stageImageAttachment()` (falling back to <= 256 KiB RAM previews in `memory-only` mode, never `os.tmpdir()`), adds the `ImageContextReference` to `ContextStore`, syncs attached context, and optionally emits `contextItemAttached`.
- `attachBase64ImageData(message, deps)`: Rejects explicitly disallowed non-empty MIME types (allowing empty MIME to be verified by magic bytes), performs a pre-decode 15 MiB check, strips generic `data:...;base64,` prefixes, and delegates to `stageAndAttachImageBuffer()`.
- `openImagePickerAndAttach(deps)`: Opens `vscode.window.showOpenDialog` filtered to `png`, `jpg`, `jpeg`, `webp`, and `gif` images, reads selected files directly on host, and stages each via `stageAndAttachImageBuffer()` while preserving workspace `relativePath`.
- `attachPastedTextAsFile(text, deps, customDisplayName?)`: Enforces the 5 MiB `COMPOSER_LIMITS.MAX_PASTED_TEXT_BYTES` limit, infers `.json` / `.md` / `.txt` + `languageId`, stages via `workspaceStorageService.stageTextAttachment()` into `attachments/_staging/paste-<8hex>.<ext>`, and attaches a `FileContextReference` (`source: 'pasted'`), falling back to an in-memory `LinesContextReference` (<= 256 KiB) in `memory-only` mode.
- `attachResourceUrisToContext(uris, deps)`: Resolves dropped, pasted, or Explorer-selected URIs, routing raster image files through `stageAndAttachImageBuffer()` and other files/folders through `resolveDroppedUri()`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `AttachmentStagingDeps` | interface | _local / re-exported_ |
| `stageAndAttachImageBuffer` | `(buffer: Buffer, displayName: string, deps: AttachmentStagingDeps, options?: ...) -> Promise<ContextReference \| undefined>` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.addDroppedFileBytesToContext()`) |
| `attachBase64ImageData` | `(message: ..., deps: AttachmentStagingDeps) -> Promise<void>` | `src/ui/sidePanel/context/contextMessageHandler.ts` (`handleContextWebviewMessage()`) |
| `openImagePickerAndAttach` | `(deps: AttachmentStagingDeps) -> Promise<void>` | `src/ui/sidePanel/context/contextMessageHandler.ts` (`handleContextWebviewMessage()`, `handleOpenAddContextPicker()`) |
| `attachPastedTextAsFile` | `(text: string, deps: AttachmentStagingDeps, customDisplayName?: string) -> Promise<void>` | `src/ui/sidePanel/context/contextMessageHandler.ts` (`handleContextWebviewMessage()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.addDroppedFileBytesToContext()`) |
| `attachResourceUrisToContext` | `(uris: readonly string[], deps: AttachmentStagingDeps) -> Promise<void>` | `src/ui/sidePanel/context/contextMessageHandler.ts` (`handleContextWebviewMessage()`, `handleOpenAddContextPicker()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.addResourceUrisToContext()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `COMPOSER_LIMITS`, `LOG_SCOPES`, `WORKSPACE_STORAGE`
  - `src/stateStore/context/index.ts` — `ContextReference`, `ContextStore`, `extractSnippetPreview`, `getFileBaseName`, `ImageContextMimeType`
  - `src/stateStore/storage/index.ts` — `detectRasterImageMime`, `TextAttachmentExt`, `WorkspaceStorageService`
  - `src/ui/sidePanel/context/metadataResolver.ts` — `resolveDroppedUri`
  - `src/ui/sidePanel/context/workspaceIndex.ts` — `toWorkspaceRelativePath`, `WorkspaceIndex`
  - `src/utils/logger/logger.ts` — `logger`
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/promptInput/config.ts` — `ExtensionToWebviewMessage`, `WebviewToExtensionMessage`
- **External packages:** `crypto`, `path`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs:** `vscode.window.showOpenDialog`, `vscode.window.showWarningMessage`, `vscode.workspace.fs.stat`, `vscode.workspace.fs.readFile`.
- **Security:** Enforces strict raster magic-byte verification, pre-decode size caps, and workspace-scoped staging via `WorkspaceStorageService` (never writing to shared `os.tmpdir()`).
