---
source: src/ui/sidePanel/context/dropZoneTreeView.ts
runtime: extension-host
layer: provider
domain: context
tier: standard
status: active
stability: public-api
summary: Registers the native Drop to Attach TreeView with TreeDragAndDropController in the Zolari sidebar for no-Shift Explorer drag-and-drop.
keywords: [drop-zone, tree-view, drag-and-drop, explorer, attached-context]
manifest_refs:
  - contributes.views: Zolari.dropZoneView
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - DropZoneTreeViewDeps
  - registerDropZoneTreeView
depends_on:
  - src/constants.ts
  - src/utils/logger/logger.ts
used_by_count: 2
used_by:
  - src/extension.ts
  - src/ui/sidePanel/context/index.ts
doc_hash: d461d614dc55
---

# `src/ui/sidePanel/context/dropZoneTreeView.ts`

## Purpose
Registers a slim native VS Code `TreeView` (`Zolari.dropZoneView`, titled **Drop to Attach**) inside the `zolari-side-panel` Secondary Side Bar container with a `TreeDragAndDropController`, enabling true no-`Shift` drag-and-drop from VS Code Explorer (and OS File Explorer) directly onto the extension host with full `vscode.Uri` paths.
- **Out of scope:** Webview iframe drop handling (`src/ui/sidePanel/components/promptInput/client/contextTray/dropZoneHandler.ts`) and attachment staging (`./attachmentStagingService.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `registerDropZoneTreeView(context, deps)`: Creates and registers `vscode.window.createTreeView(SIDE_PANEL.DROP_ZONE_VIEW_ID, ...)` with `dropMimeTypes: ['text/uri-list', 'application/vnd.code.tree.explorer']`. On `handleDrop()`, extracts all `file:` URIs from `text/uri-list` and `DataTransferFile.uri` and forwards them to `deps.onAttachUris(uris)`, falling back to `deps.onAttachFileBytes(fileName, bytes)` for OS drops that supply raw bytes without a `file:` URI.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `DropZoneTreeViewDeps` | interface | _local / re-exported_ |
| `registerDropZoneTreeView` | `(context: vscode.ExtensionContext, deps: DropZoneTreeViewDeps) -> vscode.Disposable` | `src/extension.ts` (`activate()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `LOG_SCOPES`, `SIDE_PANEL`
  - `src/utils/logger/logger.ts` — `logger`
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.window.createTreeView`, `vscode.TreeDataProvider`, `vscode.TreeDragAndDropController`, `contributes.views["zolari-side-panel"]` (`Zolari.dropZoneView`).
