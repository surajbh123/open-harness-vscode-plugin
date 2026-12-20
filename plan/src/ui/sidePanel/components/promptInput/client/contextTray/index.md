---
source: src/ui/sidePanel/components/promptInput/client/contextTray/index.ts
runtime: webview
layer: webview-ui
domain: context
tier: minimal
status: active
stability: public-api
summary: Barrel and renderAttachedContext entry point coordinating compact composer context chip rendering and drag-and-drop attachment.
keywords: [context-tray, barrel-export, attached-context, compact-chips, drop-zone]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - renderAttachedContext
  - SUPPORTED_IMAGE_MIME_TYPES
  - handleComposerPaste
  - imageMimeToExt
  - inferImageMimeFromName
  - resolveSupportedImageMime
  - stageImageFile
  - stageTextFile
  - ElectronFile
  - renderCompactContextChips
  - attachContextDropZone
depends_on:
  - src/ui/sidePanel/components/promptInput/client/contextTray/attachmentIngestor.ts
  - src/ui/sidePanel/components/promptInput/client/contextTray/compactChipsRenderer.ts
  - src/ui/sidePanel/components/promptInput/client/contextTray/dropZoneHandler.ts
type_depends_on:
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
used_by_count: 1
used_by:
  - src/ui/sidePanel/components/promptInput/client.ts
doc_hash: 3bd4b3b665bd
---

# `src/ui/sidePanel/components/promptInput/client/contextTray/index.ts`

## Purpose
Barrel module re-exporting compact context chip rendering and drop-zone attachment, plus the unified `renderAttachedContext` helper used by `promptInput/client.ts`.
- **Out of scope:** Chip DOM rendering and 2-row overflow management (`./compactChipsRenderer.ts`) and drag-and-drop URI/image parsing (`./dropZoneHandler.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `renderAttachedContext(chipsEl, state, vscode)`: Delegates directly to `renderCompactContextChips(chipsEl, state, vscode)`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `renderAttachedContext` | `(chipsEl: HTMLElement \| null, state: ComposerState, vscode: VsCodeWebviewApi) -> void` | `src/ui/sidePanel/components/promptInput/client.ts` (`syncContextViews()`) |

**Re-exports:**
- From `src/ui/sidePanel/components/promptInput/client/contextTray/attachmentIngestor.ts`: `SUPPORTED_IMAGE_MIME_TYPES`, `handleComposerPaste`, `imageMimeToExt`, `inferImageMimeFromName`, `resolveSupportedImageMime`, `stageImageFile`, `stageTextFile`, `ElectronFile`
- From `src/ui/sidePanel/components/promptInput/client/contextTray/compactChipsRenderer.ts`: `renderCompactContextChips`
- From `src/ui/sidePanel/components/promptInput/client/contextTray/dropZoneHandler.ts`: `attachContextDropZone`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/promptInput/client/contextTray/attachmentIngestor.ts` — `ElectronFile`, `handleComposerPaste`, `imageMimeToExt`, `inferImageMimeFromName`, `resolveSupportedImageMime`, `stageImageFile`, `stageTextFile`, `SUPPORTED_IMAGE_MIME_TYPES`
  - `src/ui/sidePanel/components/promptInput/client/contextTray/compactChipsRenderer.ts` — `renderCompactContextChips`
  - `src/ui/sidePanel/components/promptInput/client/contextTray/dropZoneHandler.ts` — `attachContextDropZone`
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `ComposerState`, `VsCodeWebviewApi`
<!-- AUTO:DEPS:END -->
