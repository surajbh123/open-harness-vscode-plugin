---
source: src/ui/sidePanel/components/promptInput/client/contextTray/dropZoneHandler.ts
runtime: webview
layer: webview-ui
domain: context
tier: standard
status: active
stability: public-api
summary: Attaches drag-and-drop listeners to the prompt composer to stage dropped images and extract VS Code Explorer file or folder URIs.
keywords: [drop-zone, drag-and-drop, explorer-uris, image-staging, data-transfer, attached-context]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - attachContextDropZone
depends_on:
  - src/ui/sidePanel/components/promptInput/client/contextTray/attachmentIngestor.ts
type_depends_on:
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/promptInput/client.ts
  - src/ui/sidePanel/components/promptInput/client/contextTray/index.ts
doc_hash: 2f3de91ab9e2
---

# `src/ui/sidePanel/components/promptInput/client/contextTray/dropZoneHandler.ts`

## Purpose
Attaches drag-and-drop listeners to `#composer-drop-zone` so users can drag workspace files/folders from VS Code Explorer or binary image files directly into Zolari's Attached Context.
- **Out of scope:** Host-side URI resolution, workspace validation, and context deduplication (`src/ui/sidePanel/context/contextMessageHandler.ts`), clipboard image paste (`client/composer/textareaController.ts`), and chip rendering (`./compactChipsRenderer.ts`).

## Data Flow
`VS Code Explorer / OS File Drop` --(`DragEvent` on `#composer-drop-zone`)--> `dropZoneHandler` --> (supported image `File`s: `FileReader.readAsDataURL` --(`attachImageData`)--> `Extension Host`) OR (`extractDroppedUris` --(`attachDroppedUris`)--> `Extension Host`)

## Public Contract & References
### Behaviour & Side Effects
- `attachContextDropZone(dropTargetEl, vscode, getConversationId?, highlightEl?)`: No-ops when `dropTargetEl` is null. Attaches `dragenter`, `dragover`, `dragleave`, and `drop` listeners to `window` (active while `dropTargetEl` does not have `.is-hidden`, toggling `.is-drag-over` on `highlightEl ?? dropTargetEl` via a nested `dragDepth` counter), sets `dropEffect = 'copy'`, collects deduplicated `File` objects from both `dataTransfer.files` and `dataTransfer.items`, delegates image and fallback text staging to `resolveSupportedImageMime`, `stageImageFile`, and `stageTextFile` in `./attachmentIngestor.ts`, and forwards remaining URI payloads (`application/vnd.code.uri-list`, `text/uri-list`, `ResourceURLs`, `codeeditors`, `text/plain`, and Electron `file.path`) via `attachDroppedUris`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `attachContextDropZone` | `(dropTargetEl, vscode, getConversationId?, highlightEl?) -> void` | `src/ui/sidePanel/components/promptInput/client.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/promptInput/client/contextTray/attachmentIngestor.ts` — `ElectronFile`, `resolveSupportedImageMime`, `stageImageFile`, `stageTextFile`
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `VsCodeWebviewApi`
<!-- AUTO:DEPS:END -->

- **Browser APIs:** `DragEvent`, `DataTransfer` (`files`, `text/uri-list`, `codeeditors`, `text/plain`), `FileReader.readAsDataURL`.

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `attachImageData` | `{ displayName, mimeType, base64Data }` | `stageImageFile()` for dropped supported binary image files |
| `webview -> host` | `attachDroppedFileData` | `{ conversationId?, displayName, content }` | `stageDroppedTextFile()` for sandboxed OS text drops without disk paths |
| `webview -> host` | `attachDroppedUris` | `{ uris: string[] }` | `drop` handler after `extractDroppedUris()` finds workspace/OS URIs |

## Error Handling
- **Malformed drag payloads:** Invalid JSON inside `dataTransfer.getData('codeeditors')` from unrelated drag sources is caught and silently ignored so fallback URI extraction can proceed.

## Invariants & Gotchas
- **Runtime boundary:** Webview-only module; never import `vscode`.
- **Nested drag depth tracking:** `dragDepth` increments on `dragenter`, decrements clamped at `0` on `dragleave`, and resets to `0` on `drop` so traversing child DOM nodes inside `#composer-drop-zone` does not cause `.is-drag-over` overlay flickering.
- **Mixed drop deduplication:** When images and regular files are dropped together, supported image `File` objects are staged via `attachImageData` while non-image URIs (excluding already-staged image filenames) are still forwarded via `attachDroppedUris`.
- **URI extraction precedence:** `extractDroppedUris()` reads `application/vnd.code.uri-list` and `text/uri-list` (ignoring `#` comment lines) -> VS Code `ResourceURLs` JSON array -> VS Code `codefiles` JSON path array -> VS Code `codeeditors` JSON (`entry.resource`) -> `text/plain` (only when starting with `file://`, a Windows drive path `X:\`/`X:/`, or POSIX `/`), deduplicating results with a `Set`.

## Change Coupling
- **Code siblings:** Wired in `src/ui/sidePanel/components/promptInput/client.ts`; shares supported image MIME types with `client/composer/textareaController.ts`, message contracts in `src/ui/sidePanel/components/promptInput/config.ts`, and host handlers in `src/ui/sidePanel/context/contextMessageHandler.ts`.
- **Companion assets:** `#composer-drop-zone`, `.hk-drop-overlay`, and `.is-drag-over` styling live in `src/ui/sidePanel/components/promptInput/markup.ts`, `styles/layout.css`, and `styles/contextTray.css`.
