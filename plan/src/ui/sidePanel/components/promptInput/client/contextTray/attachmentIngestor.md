---
source: src/ui/sidePanel/components/promptInput/client/contextTray/attachmentIngestor.ts
runtime: webview
layer: webview-ui
domain: context
tier: standard
status: active
stability: public-api
summary: Shared webview attachment ingestion helpers for clipboard image/file paste, large-paste auto-file interception, and FileReader staging.
keywords: [attachment-ingestor, clipboard-paste, large-paste, image-staging, file-reader, attached-context]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - SUPPORTED_IMAGE_MIME_TYPES
  - ElectronFile
  - imageMimeToExt
  - inferImageMimeFromName
  - resolveSupportedImageMime
  - stageImageFile
  - stageTextFile
  - handleComposerPaste
depends_on:
  - src/constants.ts
type_depends_on:
  - src/stateStore/context/contextTypes.ts
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
used_by_count: 3
used_by:
  - src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts
  - src/ui/sidePanel/components/promptInput/client/contextTray/dropZoneHandler.ts
  - src/ui/sidePanel/components/promptInput/client/contextTray/index.ts
doc_hash: 31a68b97c305
---

# `src/ui/sidePanel/components/promptInput/client/contextTray/attachmentIngestor.ts`

## Purpose
Centralizes browser-side attachment ingestion for the prompt composer so `textareaController.ts` and `dropZoneHandler.ts` stay focused on keyboard/submit and drag-drop mechanics without duplicating MIME detection, `FileReader` staging, or clipboard parsing.
- **Out of scope:** Drag-and-drop event listeners (`./dropZoneHandler.ts`), chip DOM rendering (`./compactChipsRenderer.ts`), textarea resizing/submission (`../composer/textareaController.ts`), and host-side disk staging (`src/ui/sidePanel/context/attachmentStagingService.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `SUPPORTED_IMAGE_MIME_TYPES`, `imageMimeToExt()`, `inferImageMimeFromName()`, `resolveSupportedImageMime()`: Synchronously resolve supported raster MIME types (`image/png`, `image/jpeg`, `image/webp`, `image/gif`) from MIME candidates or filename extensions.
- `stageImageFile(file, mimeType, vscode, conversationId?, fallbackName?)`: Reads a binary image `File` via `FileReader.readAsDataURL` and posts `attachImageData`.
- `stageTextFile(file, vscode, conversationId?, fallbackPrefix?)`: Reads a sandboxed non-image text `File` (`<= COMPOSER_LIMITS.MAX_PASTED_TEXT_BYTES`, rejecting NUL-byte binaries) via `FileReader.readAsText` and posts `attachDroppedFileData`.
- `handleComposerPaste(event, vscode, conversationId?)`: Intercepts `paste` events on `#prompt-input` in priority order: (1) synchronously captures clipboard image `DataTransferItem` / `clipboardData.files` metadata and stages via `stageImageFile()`, (2) attaches copied Explorer files/URIs (`application/vnd.code.uri-list`, `text/uri-list`, or `clipboardData.files`), and (3) intercepts large plain-text pastes (`>= COMPOSER_LIMITS.LARGE_PASTE_CHAR_THRESHOLD` or `>= COMPOSER_LIMITS.LARGE_PASTE_LINE_THRESHOLD`) and posts `attachPastedText`. Returns `true` when intercepted.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `SUPPORTED_IMAGE_MIME_TYPES` | const | _local / re-exported_ |
| `ElectronFile` | interface | `src/ui/sidePanel/components/promptInput/client/contextTray/dropZoneHandler.ts` |
| `imageMimeToExt` | `(mimeType: ImageContextMimeType) -> string` | _entry point / internal_ |
| `inferImageMimeFromName` | `(fileName?: string) -> ImageContextMimeType \| undefined` | _entry point / internal_ |
| `resolveSupportedImageMime` | `(fileName?: string, ...mimeCandidates: Array<string \| undefined>) -> ImageContextMimeType \| undefined` | `src/ui/sidePanel/components/promptInput/client/contextTray/dropZoneHandler.ts` (`attachContextDropZone()`) |
| `stageImageFile` | `(file, mimeType, vscode, conversationId?, fallbackName?) -> void` | `src/ui/sidePanel/components/promptInput/client/contextTray/dropZoneHandler.ts` (`attachContextDropZone()`) |
| `stageTextFile` | `(file: File, vscode: VsCodeWebviewApi, conversationId?: string, fallbackPrefix?) -> void` | `src/ui/sidePanel/components/promptInput/client/contextTray/dropZoneHandler.ts` (`attachContextDropZone()`) |
| `handleComposerPaste` | `(event: ClipboardEvent, vscode: VsCodeWebviewApi, conversationId?: string) -> boolean` | `src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts` (`createTextareaController()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `COMPOSER_LIMITS`
- **Internal type-only dependencies:**
  - `src/stateStore/context/contextTypes.ts` — `ImageContextMimeType`
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `VsCodeWebviewApi`
<!-- AUTO:DEPS:END -->

- **Browser APIs:** `ClipboardEvent`, `DataTransfer`, `File`, `FileReader`.

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `attachImageData` | `{ conversationId?, displayName, mimeType, base64Data }` | `stageImageFile()` |
| `webview -> host` | `attachDroppedFileData` | `{ conversationId?, displayName, content }` | `stageTextFile()` |
| `webview -> host` | `attachDroppedUris` | `{ conversationId?, uris }` | `handleComposerPaste()` for copied Explorer URIs/paths |
| `webview -> host` | `attachPastedText` | `{ conversationId?, text }` | `handleComposerPaste()` for large plain-text pastes |

## Invariants & Gotchas
- **Runtime boundary:** Webview-only module; never import `vscode` or Node modules.
- **Synchronous clipboard metadata capture:** Chromium clears `DataTransferItem.type` immediately after the `paste` handler returns; `handleComposerPaste()` resolves `mimeType` and `fallbackName` synchronously before calling `reader.readAsDataURL()`.
