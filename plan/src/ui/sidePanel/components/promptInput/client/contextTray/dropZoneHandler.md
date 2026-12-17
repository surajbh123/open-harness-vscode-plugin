# `src/ui/sidePanel/components/promptInput/client/contextTray/dropZoneHandler.ts`

## Purpose
Attaches drag-and-drop listeners to `#composer-drop-zone` so users can drag workspace files/folders from VS Code Explorer (`attachDroppedUris`) or binary image files (`image/png`, `image/jpeg`, `image/webp`, `image/gif` → `attachImageData`) directly into Zolari's Attached Context.

## Exports
- `attachContextDropZone(dropZoneEl: HTMLElement | null, vscode: VsCodeWebviewApi): void`
