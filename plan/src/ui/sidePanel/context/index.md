---
source: src/ui/sidePanel/context/index.ts
runtime: extension-host
layer: service
domain: context
tier: minimal
status: active
stability: public-api
summary: Barrel entry point re-exporting the extension-host context engine modules (workspace index, metadata resolver, search service, navigator, and message handler).
keywords: [context, barrel, workspace-index, metadata-resolver, context-search, context-navigator]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - AttachmentStagingDeps
  - attachBase64ImageData
  - attachPastedTextAsFile
  - attachResourceUrisToContext
  - openImagePickerAndAttach
  - stageAndAttachImageBuffer
  - DropZoneTreeViewDeps
  - registerDropZoneTreeView
  - ContextMessageHandlerDeps
  - handleContextWebviewMessage
  - openContextItem
  - openExternalUrl
  - openFileInEditor
  - openSelectionInEditor
  - revealFolderInExplorer
  - ContextSearchDeps
  - ContextSearchResult
  - searchContext
  - resolveContextAttachment
  - resolveDroppedUri
  - IndexedFileEntry
  - IndexedFolderEntry
  - WorkspaceIndex
  - WorkspaceIndexSnapshot
  - toWorkspaceRelativePath
depends_on:
  - src/ui/sidePanel/context/attachmentStagingService.ts
  - src/ui/sidePanel/context/contextMessageHandler.ts
  - src/ui/sidePanel/context/contextNavigator.ts
  - src/ui/sidePanel/context/contextSearchService.ts
  - src/ui/sidePanel/context/dropZoneTreeView.ts
  - src/ui/sidePanel/context/metadataResolver.ts
  - src/ui/sidePanel/context/workspaceIndex.ts
used_by_count: 2
used_by:
  - src/extension.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 1d4db504661d
---

# `src/ui/sidePanel/context/index.ts`

## Purpose
Public barrel entry point for the extension-host context engine, re-exporting the workspace indexer, attachment metadata resolver, mention search service, IDE navigator, and webview message handler.
- **Out of scope:** Context state persistence and shared context types (`src/stateStore/context/index.ts`) and side panel provider orchestration (`src/ui/sidePanel/sidePanelProvider.ts`).

## Public Contract & References
<!-- AUTO:REFS:START -->
**Re-exports:**
- From `src/ui/sidePanel/context/attachmentStagingService.ts`: `AttachmentStagingDeps`, `attachBase64ImageData`, `attachPastedTextAsFile`, `attachResourceUrisToContext`, `openImagePickerAndAttach`, `stageAndAttachImageBuffer`
- From `src/ui/sidePanel/context/dropZoneTreeView.ts`: `DropZoneTreeViewDeps`, `registerDropZoneTreeView`
- From `src/ui/sidePanel/context/contextMessageHandler.ts`: `ContextMessageHandlerDeps`, `handleContextWebviewMessage`
- From `src/ui/sidePanel/context/contextNavigator.ts`: `openContextItem`, `openExternalUrl`, `openFileInEditor`, `openSelectionInEditor`, `revealFolderInExplorer`
- From `src/ui/sidePanel/context/contextSearchService.ts`: `ContextSearchDeps`, `ContextSearchResult`, `searchContext`
- From `src/ui/sidePanel/context/metadataResolver.ts`: `resolveContextAttachment`, `resolveDroppedUri`
- From `src/ui/sidePanel/context/workspaceIndex.ts`: `IndexedFileEntry`, `IndexedFolderEntry`, `WorkspaceIndex`, `WorkspaceIndexSnapshot`, `toWorkspaceRelativePath`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/context/attachmentStagingService.ts` — `attachBase64ImageData`, `AttachmentStagingDeps`, `attachPastedTextAsFile`, `attachResourceUrisToContext`, `openImagePickerAndAttach`, `stageAndAttachImageBuffer`
  - `src/ui/sidePanel/context/contextMessageHandler.ts` — `ContextMessageHandlerDeps`, `handleContextWebviewMessage`
  - `src/ui/sidePanel/context/contextNavigator.ts` — `openContextItem`, `openExternalUrl`, `openFileInEditor`, `openSelectionInEditor`, `revealFolderInExplorer`
  - `src/ui/sidePanel/context/contextSearchService.ts` — `ContextSearchDeps`, `ContextSearchResult`, `searchContext`
  - `src/ui/sidePanel/context/dropZoneTreeView.ts` — `DropZoneTreeViewDeps`, `registerDropZoneTreeView`
  - `src/ui/sidePanel/context/metadataResolver.ts` — `resolveContextAttachment`, `resolveDroppedUri`
  - `src/ui/sidePanel/context/workspaceIndex.ts` — `IndexedFileEntry`, `IndexedFolderEntry`, `toWorkspaceRelativePath`, `WorkspaceIndex`, `WorkspaceIndexSnapshot`
<!-- AUTO:DEPS:END -->
